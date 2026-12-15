import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Users, User, AlertCircle, CalendarClock, ArrowLeftRight, ArrowRight, ArrowLeft, Check, X, Loader2, Search,
    ShieldCheck, PartyPopper, SlidersHorizontal
} from 'lucide-react';
import { asistenciaService } from '../../services/api';
import { nombrePropio, primeraMayuscula } from '../../utils/formatoRRHH';
import SelectorVistaEquipo from './SelectorVistaEquipo';
import { EncabezadoVista, Mosaicos, Mosaico, TONO } from '../ui';
import '../../styles/asiste-ui/coordinadores.css';

// Coordinadores del jefe y su gente (backend asistencia.md §135), con el diseño de Downloads/Kit Vista Coordinadores.
// El jefe (hoy Kevin Buitrago y Mayra Barbosa) pasa una persona o varias de un coordinador a otro de la misma campaña,
// hoy o desde una fecha. Siempre en dos pasos: destino y fecha → revisión del servidor → confirmar. Las reglas las
// valida el backend (previsualizar / cambiar); esta pantalla solo las anticipa para no dejar equivocarse.

const SIN = 'sin';
const MAX_DESTINOS_VISIBLES = 4;
const sinTildes = (s = '') => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const mensajeDeError = (err, porDefecto) => err?.response?.data?.message || porDefecto;
const iniciales = (nombre = '') => {
    const partes = String(nombre).trim().split(/\s+/).filter(Boolean);
    if (partes.length === 0) return '?';
    // Nombre + primer apellido: "Laura Alejandra Acero Tovar" → LA.
    const apellido = partes.length >= 3 ? partes[partes.length - 2] : partes[partes.length - 1];
    return `${partes[0][0]}${partes.length > 1 ? apellido[0] : ''}`.toUpperCase();
};
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
// Fechas de negocio 'AAAA-MM-DD' (Bogotá, del servidor): se formatean como texto, sin pasar por Date (sin corrimiento UTC).
const fechaLarga = (f) => { const [a, m, d] = String(f).slice(0, 10).split('-'); return `${Number(d)} de ${MESES[Number(m) - 1]} de ${a}`; };
const fechaCorta = (f) => { const [, m, d] = String(f).slice(0, 10).split('-'); return `${Number(d)} de ${MESES[Number(m) - 1]}`; };
const sumarUnDia = (f) => { const d = new Date(`${f}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const listaNombres = (nombres) => (nombres.length <= 1 ? nombres.join('') : `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`);
const primerNombre = (nombre) => nombrePropio(nombre || '').split(' ')[0];

// Color por campaña (id): del 1 al 4 en orden de id, y se repite. El nombre siempre acompaña al color.
function useColoresCampania(vista) {
    return useMemo(() => {
        const ids = new Set();
        (vista?.coordinadores || []).forEach((c) => c.campania_id != null && ids.add(Number(c.campania_id)));
        [...(vista?.sin_coordinador || []), ...(vista?.otros || []).flatMap((o) => o.personas)]
            .forEach((p) => p.campania_id != null && ids.add(Number(p.campania_id)));
        const mapa = new Map([...ids].sort((a, b) => a - b).map((id, i) => [id, (i % 4) + 1]));
        return (id) => mapa.get(Number(id)) || 1;
    }, [vista]);
}

const Campania = ({ nombre, color }) => (nombre ? <span className={`co-camp co-camp--${color}`}>{nombre}</span> : null);

// Foco atrapado dentro del modal y Esc para cerrar; al cerrar, el foco vuelve a donde estaba.
function useFocoAtrapado(ref, onEscape) {
    const escRef = useRef(onEscape);
    escRef.current = onEscape;
    useEffect(() => {
        const anterior = document.activeElement;
        const nodo = ref.current;
        const enfocables = () => [...nodo.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled])')];
        enfocables()[0]?.focus();
        const alTeclear = (e) => {
            if (e.key === 'Escape') { e.preventDefault(); escRef.current(); return; }
            if (e.key !== 'Tab') return;
            const lista = enfocables();
            if (lista.length === 0) return;
            const primero = lista[0];
            const ultimo = lista[lista.length - 1];
            if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
            else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
        };
        nodo.addEventListener('keydown', alTeclear);
        return () => { nodo.removeEventListener('keydown', alTeclear); anterior?.focus?.(); };
    }, [ref]);
}

// ---------------------------------------------------------------- Modal de cambio (paso 1 y paso 2)

const ModalCambio = ({ personas, grupoDe, coordinadores, colorDe, hoy, fechaMaxima, destinoInicial, onClose, onHecho }) => {
    const ref = useRef(null);
    const [paso, setPaso] = useState(1);
    const [destinoId, setDestinoId] = useState(destinoInicial ? String(destinoInicial) : '');
    const [cuando, setCuando] = useState('hoy');
    const [fecha, setFecha] = useState('');
    const [verTodos, setVerTodos] = useState(false);
    const [revision, setRevision] = useState(null);
    const [trabajando, setTrabajando] = useState(false);
    const [error, setError] = useState(null);
    const [errorTodoNada, setErrorTodoNada] = useState(null);

    const cerrar = () => { if (!trabajando) onClose(); };
    useFocoAtrapado(ref, cerrar);

    const manana = sumarUnDia(hoy);
    const fechaEfectiva = cuando === 'hoy' ? hoy : fecha;
    const fechaValida = cuando === 'hoy' || Boolean(fecha && fecha >= manana && fecha <= fechaMaxima);

    // Campañas de la selección; el coordinador de origen sale de los destinos solo si todas vienen de él.
    const campanias = [...new Set(personas.map((p) => Number(p.campania_id)))];
    const nombresCampania = [...new Set(personas.map((p) => p.campania).filter(Boolean))];
    const origenes = [...new Set(personas.map((p) => Number(p.jefe_inmediato_id) || 0))];
    const origenUnico = origenes.length === 1 ? coordinadores.find((c) => Number(c.id) === origenes[0]) : null;
    const candidatos = coordinadores.filter((c) => !origenUnico || c.id !== origenUnico.id);
    const disponibles = candidatos.filter((c) => campanias.includes(Number(c.campania_id)));
    const otrasCampanias = candidatos.filter((c) => !campanias.includes(Number(c.campania_id)));
    const destinoSel = disponibles.find((c) => String(c.id) === destinoId);
    // El elegido va siempre entre los visibles aunque esté más abajo en la lista.
    const visibles = verTodos ? disponibles : disponibles.filter((c, i) => i < MAX_DESTINOS_VISIBLES || String(c.id) === destinoId);
    const ocultos = disponibles.length - visibles.length;

    // Carga antes → después: los elegidos de su campaña que no están ya con él. La cifra definitiva es la de la revisión.
    const cargaMax = Math.max(1, ...coordinadores.map((c) => c.personas.length));
    const llegan = (c) => personas.filter((p) => Number(p.campania_id) === Number(c.campania_id) && Number(p.jefe_inmediato_id) !== Number(c.id)).length;

    const motivoOtraCampania = (c) => (personas.length === 1
        ? `${primerNombre(personas[0].nombre)} es de ${personas[0].campania || 'otra campaña'} y ${primerNombre(c.nombre)} es de ${c.campania || 'otra campaña'}`
        : `Otra campaña · solo se mueve dentro de ${listaNombres(nombresCampania)}`);

    const datos = (ids) => ({ empleados: ids, destino_id: Number(destinoId), fecha: fechaEfectiva });

    const revisar = async () => {
        setTrabajando(true);
        setError(null);
        try {
            const { data } = await asistenciaService.previsualizarCambioCoordinador(datos(personas.map((p) => p.id)));
            setRevision(data);
            setPaso(2);
        } catch (err) {
            setError(mensajeDeError(err, 'No se pudo revisar el cambio'));
        } finally {
            setTrabajando(false);
        }
    };

    const confirmar = async () => {
        setTrabajando(true);
        setErrorTodoNada(null);
        try {
            await asistenciaService.cambiarCoordinador(datos(revision.aceptados.map((a) => a.empleado_id)));
            const destino = nombrePropio(revision.destino.nombre);
            const [a, m, d] = String(revision.fecha).slice(0, 10).split("-");
            onHecho(revision.inmediato
                ? `${n === 1 ? "1 persona pasó" : `${n} personas pasaron`} a ${destino}.`
                : `${n === 1 ? "Quedó programado 1 cambio" : `Quedaron programados ${n} cambios`} a ${destino} para el ${d}/${m}/${a}.`);
        } catch (err) {
            // Todo o nada: no se aplicó a nadie. Se muestra la causa y se recalcula la revisión con lo de ahora.
            setErrorTodoNada(mensajeDeError(err, 'No se hizo ningún cambio.'));
            try {
                const { data } = await asistenciaService.previsualizarCambioCoordinador(datos(personas.map((p) => p.id)));
                setRevision(data);
            } catch { /* queda la revisión anterior; el error ya está a la vista */ }
        } finally {
            setTrabajando(false);
        }
    };

    const volver = () => { setPaso(1); setRevision(null); setErrorTodoNada(null); };
    const n = revision?.aceptados.length ?? 0;
    const nombreDestino = destinoSel ? nombrePropio(destinoSel.nombre) : '';
    const desde = (p) => (grupoDe(p.id)?.tipo === 'sin' || !p.jefe_inmediato ? 'Sin coordinador' : nombrePropio(p.jefe_inmediato));

    const avisoCuando = cuando === 'hoy' ? (
        <div className="co-bloque co-bloque--warn co-bloque--aviso">
            <CalendarClock size={18} />
            <div>
                <strong>Se aplica hoy, apenas confirmes.</strong>
                La ficha de RRHH cambia de jefe inmediato{nombreDestino ? ` y ${nombreDestino} verá a ${personas.length === 1 ? 'esta persona' : 'estas personas'} en su equipo` : ''}.
            </div>
        </div>
    ) : (
        <div className="co-bloque co-bloque--info co-bloque--aviso">
            <CalendarClock size={18} />
            <div>
                <strong>{fecha ? `Queda programado para el ${fechaLarga(fecha)}.` : 'Elige la fecha desde la que aplica.'}</strong>
                Se aplica solo ese día a la medianoche. Puedes cancelarlo antes.
            </div>
        </div>
    );

    return (
        <div className="co-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
            <div className="co-modal" ref={ref} role="dialog" aria-modal="true" aria-labelledby="co-modal-titulo">
                <div className="co-modal-head">
                    <span className="co-modal-head-ico"><ArrowLeftRight size={20} strokeWidth={1.9} /></span>
                    <div>
                        <h2 id="co-modal-titulo">
                            {paso === 1 ? `Mover ${plural(personas.length, 'persona', 'personas')} a otro coordinador` : 'Revisa antes de aplicar'}
                        </h2>
                        <p>{paso === 1 ? 'Elige el destino y desde cuándo. Antes de aplicar, revisas el resultado.' : 'Todo o nada: si alguien ya no se puede mover, no se aplica a nadie.'}</p>
                    </div>
                    <button type="button" className="co-modal-cerrar" onClick={cerrar} disabled={trabajando} aria-label="Cerrar"><X size={20} /></button>
                </div>

                <div className="co-modal-body" aria-live="polite">
                    <div className="co-pasos">
                        <span className={`co-paso ${paso === 1 ? 'is-activo' : 'is-hecho'}`} aria-current={paso === 1 ? 'step' : undefined}>
                            <b>{paso === 1 ? '1' : <Check size={13} strokeWidth={3} />}</b> Destino y fecha
                        </span>
                        <hr />
                        <span className={`co-paso ${paso === 2 ? 'is-activo' : ''}`} aria-current={paso === 2 ? 'step' : undefined}><b>2</b> Revisión</span>
                    </div>

                    {paso === 1 ? (
                        <>
                            <div>
                                <p className="co-etiqueta">Pasan a</p>
                                <div className="co-quienes">
                                    {personas.map((p) => (
                                        <span key={p.id} className="co-quien"><strong>{nombrePropio(p.nombre)}</strong> · {desde(p)}</span>
                                    ))}
                                </div>
                            </div>

                            <div role="radiogroup" aria-labelledby="co-destino-titulo">
                                <p className="co-etiqueta" id="co-destino-titulo">
                                    Coordinador nuevo
                                    {campanias.length === 1 && <Campania nombre={personas[0].campania} color={colorDe(personas[0].campania_id)} />}
                                    <small>{campanias.length === 1 ? `Misma campaña que ${personas.length === 1 ? 'la persona' : `las ${personas.length} personas`}` : 'Misma campaña primero'}</small>
                                </p>
                                {disponibles.length === 0 ? (
                                    <p className="co-ayuda">No tienes otro coordinador de {listaNombres(nombresCampania) || 'esa campaña'}.</p>
                                ) : (
                                    <div className="co-destinos">
                                        {visibles.map((c) => {
                                            const elegido = String(c.id) === destinoId;
                                            const antes = c.personas.length;
                                            const despues = antes + llegan(c);
                                            const valor = elegido ? despues : antes;
                                            return (
                                                <label key={c.id} className={`co-destino ${elegido ? 'is-sel' : ''}`}>
                                                    <input type="radio" name="co-destino" value={c.id} checked={elegido} onChange={() => setDestinoId(String(c.id))} />
                                                    <span className="co-avatar">{iniciales(nombrePropio(c.nombre))}</span>
                                                    <span className="co-destino-cuerpo">
                                                        <strong>{nombrePropio(c.nombre)}</strong>
                                                        <span className="co-meta"><Campania nombre={c.campania} color={colorDe(c.campania_id)} /><span className="co-cc">{c.centro_costo}</span></span>
                                                    </span>
                                                    <span className="co-carga">
                                                        <span className="co-carga-top">Carga <b>{elegido && despues !== antes ? `${antes} → ${despues}` : antes}</b></span>
                                                        <span className="co-barra" aria-hidden="true"><i style={{ width: `${Math.min(100, (valor / Math.max(cargaMax, despues)) * 100)}%` }} /></span>
                                                    </span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                )}
                                {(ocultos > 0 || origenUnico) && (
                                    <p className="co-ayuda" style={{ marginTop: 6 }}>
                                        {ocultos > 0 && <button type="button" className="co-btn co-btn--enlace" onClick={() => setVerTodos(true)}>+ {plural(ocultos, 'coordinador más', 'coordinadores más')}</button>}
                                        {origenUnico && <>{ocultos > 0 ? ' · ' : ''}{nombrePropio(origenUnico.nombre)} no aparece porque ya {personas.length === 1 ? 'la tiene' : 'las tiene'} a cargo.</>}
                                    </p>
                                )}
                            </div>

                            {otrasCampanias.length > 0 && (
                                <div>
                                    <p className="co-etiqueta">No disponibles · son de otra campaña</p>
                                    <div className="co-destinos">
                                        {otrasCampanias.map((c) => (
                                            <label key={c.id} className="co-destino is-off">
                                                <input type="radio" name="co-destino" disabled aria-describedby={`co-motivo-${c.id}`} />
                                                <span className="co-avatar">{iniciales(nombrePropio(c.nombre))}</span>
                                                <span className="co-destino-cuerpo">
                                                    <strong>{nombrePropio(c.nombre)}</strong>
                                                    <span className="co-meta"><Campania nombre={c.campania} color={colorDe(c.campania_id)} /><span className="co-cc">{c.centro_costo}</span></span>
                                                </span>
                                                <span className="co-destino-motivo" id={`co-motivo-${c.id}`}>{motivoOtraCampania(c)}</span>
                                            </label>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div>
                                <p className="co-etiqueta">Desde cuándo</p>
                                <div className="co-cuando">
                                    <div className="co-seg" role="group" aria-label="Desde cuándo">
                                        <button type="button" aria-pressed={cuando === 'hoy'} onClick={() => setCuando('hoy')}>Hoy</button>
                                        <button type="button" aria-pressed={cuando === 'fecha'} onClick={() => { setCuando('fecha'); if (!fecha) setFecha(manana); }}>Desde una fecha</button>
                                    </div>
                                    {cuando === 'fecha' ? (
                                        <>
                                            <input type="date" className="ai-input" aria-label="Fecha desde la que aplica" min={manana} max={fechaMaxima} value={fecha}
                                                onChange={(e) => setFecha(e.target.value)} />
                                            <span className="co-ayuda">Se aplica ese día a la medianoche · hasta el {fechaLarga(fechaMaxima)}</span>
                                        </>
                                    ) : <span className="co-ayuda">Se aplica apenas confirmes.</span>}
                                </div>
                            </div>
                            {error && <div className="co-bloque co-bloque--danger co-bloque--aviso" role="alert"><AlertCircle size={18} /><div>{error}</div></div>}
                        </>
                    ) : (
                        <>
                            {errorTodoNada && (
                                <div className="co-bloque co-bloque--danger co-bloque--aviso" role="alert">
                                    <AlertCircle size={18} />
                                    <div><strong>No se hizo ningún cambio.</strong>{errorTodoNada.replace(/^No se hizo ningún cambio\.?\s*/, '') || 'Revisa de nuevo y confirma.'}</div>
                                </div>
                            )}
                            <div className="co-chips">
                                <span className="co-chip co-chip--info">Destino · {nombrePropio(revision.destino.nombre)}</span>
                                <span className="co-chip co-chip--info">{revision.inmediato ? 'Desde hoy' : `Desde ${fechaLarga(revision.fecha)}`}</span>
                            </div>
                            {n > 0 && (
                                <section className="co-bloque co-bloque--ok" aria-labelledby="co-pasan">
                                    <h3 id="co-pasan"><Check size={16} /> Pasan a {nombrePropio(revision.destino.nombre)} ({n})</h3>
                                    <ul>
                                        {revision.aceptados.map((a) => (
                                            <li key={a.empleado_id}>{nombrePropio(a.nombre)}<span>{a.jefe_anterior && grupoDe(a.empleado_id)?.tipo !== 'sin' ? `hoy con ${nombrePropio(a.jefe_anterior)}` : 'hoy sin coordinador'}</span></li>
                                        ))}
                                    </ul>
                                </section>
                            )}
                            {revision.rechazados.length > 0 && (
                                <section className="co-bloque co-bloque--warn" aria-labelledby="co-no-pasan">
                                    <h3 id="co-no-pasan"><AlertCircle size={16} /> No pasan ({revision.rechazados.length})</h3>
                                    <ul>
                                        {revision.rechazados.map((r) => (
                                            <li key={r.empleado_id}>{nombrePropio(r.nombre || `#${r.empleado_id}`)}<span>{r.motivo}</span></li>
                                        ))}
                                    </ul>
                                </section>
                            )}
                            {n === 0 && <p className="co-ayuda">Nadie se puede mover con este destino y fecha. Vuelve y elige otro.</p>}
                            {avisoCuando}
                        </>
                    )}
                </div>

                <div className="co-modal-foot">
                    {paso === 1 ? (
                        <>
                            <button type="button" className="co-btn" onClick={cerrar}>Cancelar</button>
                            <button type="button" className="co-btn co-btn--primario" onClick={revisar} disabled={!destinoSel || !fechaValida || trabajando} aria-busy={trabajando}>
                                {trabajando && <Loader2 size={15} className="animate-spin" />} Continuar <ArrowRight size={15} />
                            </button>
                        </>
                    ) : (
                        <>
                            <button type="button" className="co-btn" onClick={volver} disabled={trabajando}><ArrowLeft size={15} /> Volver</button>
                            <button type="button" className="co-btn co-btn--primario" onClick={confirmar} disabled={n === 0 || trabajando} aria-busy={trabajando}>
                                {trabajando && <Loader2 size={15} className="animate-spin" />}
                                {revision.inmediato ? `Pasar ${plural(n, 'persona', 'personas')}` : `Programar ${plural(n, 'cambio', 'cambios')}`}
                            </button>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};

// ---------------------------------------------------------------- Vista

const Esqueleto = () => (
    <div aria-busy="true" aria-label="Cargando coordinadores">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 16 }}>
            {[0, 1, 2, 3].map((i) => <div key={i} className="co-esq" style={{ height: 92 }} />)}
        </div>
        <div className="co-esq" style={{ height: 58, marginBottom: 16 }} />
        <div className="co-main">
            <div className="co-panel" style={{ padding: 12 }}>{[0, 1, 2, 3, 4].map((i) => <div key={i} className="co-esq" style={{ height: 52, marginBottom: 10 }} />)}</div>
            <div className="co-panel" style={{ padding: 12 }}>{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="co-esq" style={{ height: 42, marginBottom: 12 }} />)}</div>
        </div>
    </div>
);

const CoordinadoresEquipo = ({ vistaEquipo = false }) => {
    const [vista, setVista] = useState(null);
    const [loading, setLoading] = useState(true);
    const [errorCarga, setErrorCarga] = useState(null);
    const [aviso, setAviso] = useState(null);
    const [errorAccion, setErrorAccion] = useState(null);
    const [busqueda, setBusqueda] = useState('');
    const [campania, setCampania] = useState('');
    const [grupoSel, setGrupoSel] = useState(null);
    const [seleccion, setSeleccion] = useState(new Set());
    const [modal, setModal] = useState(null); // { personas, destinoInicial }
    const [destinoSugerido, setDestinoSugerido] = useState(null); // coordinador sin gente al que se le eligen personas
    const [cancelando, setCancelando] = useState(null);
    const progRef = useRef(null);

    const cargar = useCallback(async () => {
        setLoading(true);
        setErrorCarga(null);
        try {
            const { data } = await asistenciaService.getCoordinadoresEquipo();
            setVista(data);
        } catch (err) {
            setErrorCarga(mensajeDeError(err, 'No se pudieron cargar los coordinadores'));
        } finally {
            setLoading(false);
        }
    }, []);
    useEffect(() => { cargar(); }, [cargar]);

    const colorDe = useColoresCampania(vista);

    // Grupos: Sin coordinador, cada coordinador y cada jefe inmediato que no es coordinador (formadores).
    const grupos = useMemo(() => {
        if (!vista) return [];
        return [
            { clave: SIN, tipo: 'sin', titulo: 'Sin coordinador', personas: vista.sin_coordinador },
            ...vista.coordinadores.map((c) => ({ clave: `c${c.id}`, tipo: 'coord', id: c.id, titulo: nombrePropio(c.nombre), campania: c.campania, campania_id: c.campania_id, centro: c.centro_costo, personas: c.personas })),
            ...vista.otros.map((o) => ({ clave: `o${o.id}`, tipo: 'otro', id: o.id, titulo: nombrePropio(o.nombre), cargo: primeraMayuscula(o.cargo || 'Otro cargo'), personas: o.personas }))
        ];
    }, [vista]);
    const grupoDePersona = useMemo(() => {
        const mapa = new Map();
        grupos.forEach((g) => g.personas.forEach((p) => mapa.set(Number(p.id), g)));
        return mapa;
    }, [grupos]);
    const grupoDe = useCallback((id) => grupoDePersona.get(Number(id)), [grupoDePersona]);
    const todas = useMemo(() => grupos.flatMap((g) => g.personas), [grupos]);
    const campanias = useMemo(() => {
        const nombres = new Set();
        [...(vista?.coordinadores || []), ...todas].forEach((x) => x.campania && nombres.add(x.campania));
        return [...nombres].sort((a, b) => a.localeCompare(b));
    }, [vista, todas]);

    // Filtros: búsqueda (nombre o cédula) y campaña, sobre la gente de cada grupo.
    const q = sinTildes(busqueda.trim());
    const hayFiltro = Boolean(q || campania);
    const gruposVisibles = useMemo(() => grupos
        .map((g) => ({
            ...g,
            visibles: g.personas.filter((p) => (!campania || p.campania === campania)
                && (!q || sinTildes(p.nombre).includes(q) || String(p.cedula || '').includes(q)))
        }))
        .filter((g) => g.tipo === 'sin'
            || (q ? g.visibles.length > 0 : (!campania || (g.tipo === 'coord' ? g.campania === campania : g.visibles.length > 0)))), [grupos, q, campania]);
    const sinResultados = Boolean(q) && gruposVisibles.every((g) => g.visibles.length === 0);

    // Grupo a la vista: "Sin coordinador" si tiene gente; si no, el primer coordinador. Con búsqueda, el primero con resultados.
    useEffect(() => {
        if (!vista) return;
        const actual = gruposVisibles.find((g) => g.clave === grupoSel);
        if (q && (!actual || actual.visibles.length === 0)) {
            const conResultados = gruposVisibles.find((g) => g.visibles.length > 0);
            if (conResultados) { setGrupoSel(conResultados.clave); return; }
        }
        if (actual) return;
        setGrupoSel(vista.sin_coordinador.length > 0 ? SIN : (gruposVisibles.find((g) => g.tipo === 'coord')?.clave || SIN));
    }, [vista, gruposVisibles, grupoSel, q]);

    // Tras recargar, la selección conserva solo a quien sigue en el equipo y sin cambio programado.
    useEffect(() => {
        const elegibles = new Set(todas.filter((p) => !p.programado).map((p) => p.id));
        setSeleccion((s) => new Set([...s].filter((id) => elegibles.has(id))));
    }, [todas]);

    const grupo = gruposVisibles.find((g) => g.clave === grupoSel) || null;
    const elegidas = useMemo(() => todas.filter((p) => seleccion.has(p.id)), [todas, seleccion]);
    const elegidasDe = (g) => g.personas.filter((p) => seleccion.has(p.id)).length;
    const gruposDeElegidas = [...new Set(elegidas.map((p) => grupoDe(p.id)?.titulo).filter(Boolean))];

    const alternar = (id) => setSeleccion((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    const alternarTodas = (ids, marcar) => setSeleccion((s) => { const n = new Set(s); ids.forEach((id) => (marcar ? n.add(id) : n.delete(id))); return n; });

    const cargaMax = Math.max(1, ...grupos.filter((g) => g.tipo !== 'sin').map((g) => g.personas.length));
    const coordsPorCampania = useMemo(() => {
        const mapa = new Map();
        gruposVisibles.filter((g) => g.tipo === 'coord').forEach((g) => {
            const clave = g.campania || 'Sin campaña';
            if (!mapa.has(clave)) mapa.set(clave, []);
            mapa.get(clave).push(g);
        });
        return [...mapa.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    }, [gruposVisibles]);
    const formadores = gruposVisibles.filter((g) => g.tipo === 'otro');
    const sinGrupo = gruposVisibles.find((g) => g.tipo === 'sin');
    const haySinCoordinador = (vista?.sin_coordinador.length ?? 0) > 0;

    const abrirModal = (personas) => { setErrorAccion(null); setModal({ personas, destinoInicial: destinoSugerido }); };
    const hecho = (mensaje) => { setModal(null); setSeleccion(new Set()); setDestinoSugerido(null); setAviso(mensaje); cargar(); };

    // "Elegir personas para pasarle" (coordinador sin gente): lleva al grupo con gente de su campaña y lo deja como destino.
    const elegirParaPasarle = (g) => {
        const misma = (x) => x.personas.some((p) => Number(p.campania_id) === Number(g.campania_id) && !p.programado);
        const origen = grupos.find((x) => x.tipo === 'sin' && misma(x)) || grupos.find((x) => x.clave !== g.clave && misma(x));
        setDestinoSugerido(g.id);
        setBusqueda('');
        if (origen) setGrupoSel(origen.clave);
        setAviso(`Elige a quién pasarle a ${g.titulo} y usa "Mover a otro coordinador": quedará elegido como destino.`);
    };

    const cancelar = async (ids) => {
        setCancelando(ids.join(','));
        setErrorAccion(null);
        try {
            const { data } = await asistenciaService.cancelarCambiosCoordinador(ids);
            setAviso(data.message);
            await cargar();
        } catch (err) {
            setErrorAccion(mensajeDeError(err, 'No se pudo cancelar'));
        } finally {
            setCancelando(null);
        }
    };

    const lotes = useMemo(() => {
        const mapa = new Map();
        (vista?.programados || []).forEach((p) => { if (!mapa.has(p.lote)) mapa.set(p.lote, []); mapa.get(p.lote).push(p); });
        return [...mapa.values()];
    }, [vista]);
    const totalProgramados = vista?.programados.length ?? 0;
    const idsTodos = (vista?.programados || []).map((p) => p.id).join(',');
    const origenLote = (lote) => listaNombres([...new Set(lote.map((p) => (p.jefe_anterior_id && grupoDe(p.empleado_id)?.tipo !== 'sin' ? nombrePropio(p.jefe_anterior || '') : 'Sin coordinador')))]);

    const filaRail = (g, formador = false) => {
        const cuenta = hayFiltro ? g.visibles.length : g.personas.length;
        const marcadas = elegidasDe(g);
        return (
            <li key={g.clave}>
                <button type="button" className={`co-rail-fila ${grupoSel === g.clave ? 'is-sel' : ''}`} aria-pressed={grupoSel === g.clave}
                    onClick={() => setGrupoSel(g.clave)} aria-label={`${g.titulo}, ${plural(cuenta, 'persona', 'personas')}${marcadas ? `, ${marcadas} elegidas` : ''}`}>
                    <span className="co-avatar">{iniciales(g.titulo)}</span>
                    <span className="co-rail-cuerpo">
                        <span className="co-rail-nombre">{g.titulo}</span>
                        <span className="co-meta">
                            {formador ? <span className="co-camp co-camp--gris">{g.cargo}</span> : <><Campania nombre={g.campania} color={colorDe(g.campania_id)} /><span className="co-cc">{g.centro}</span></>}
                            {marcadas > 0 && <span className="co-chip co-chip--info">{plural(marcadas, 'elegida', 'elegidas')}</span>}
                        </span>
                        <span className={`co-barra ${formador ? 'co-barra--gris' : ''}`} aria-hidden="true"><i style={{ width: `${(g.personas.length / cargaMax) * 100}%` }} /></span>
                    </span>
                    <span className="co-rail-num">{cuenta}</span>
                </button>
            </li>
        );
    };

    const panelGente = () => {
        if (sinResultados) {
            return (
                <div className="co-vacio">
                    <span className="co-vacio-ico"><Search size={26} /></span>
                    <h3>No encontramos a «{busqueda.trim()}»</h3>
                    <p>Revisa el nombre o la cédula, o quita el filtro de campaña.</p>
                    <button type="button" className="co-btn" onClick={() => setBusqueda('')}>Limpiar búsqueda</button>
                </div>
            );
        }
        if (!grupo) return null;
        const lista = grupo.visibles;
        const elegibles = lista.filter((p) => !p.programado);
        const todasMarcadas = elegibles.length > 0 && elegibles.every((p) => seleccion.has(p.id));
        const total = plural(grupo.personas.length, 'persona', 'personas');
        let sub;
        if (grupo.tipo === 'sin') {
            sub = grupo.personas.length > 0
                ? <><span className="co-chip co-chip--warn">{total}</span> Sin jefe inmediato o con un coordinador retirado</>
                : <span className="co-chip co-chip--ok"><Check size={12} /> 0 personas</span>;
        } else if (grupo.tipo === 'coord') {
            sub = <><Campania nombre={grupo.campania} color={colorDe(grupo.campania_id)} /> {grupo.centro} · Coordinador · {total}</>;
        } else {
            sub = <><span className="co-camp co-camp--gris">{grupo.cargo}</span> Jefe inmediato que no es coordinador · {total}</>;
        }

        let cuerpo;
        if (lista.length === 0 && grupo.tipo === 'sin' && !hayFiltro) {
            cuerpo = (
                <div className="co-vacio co-vacio--ok">
                    <span className="co-vacio-ico"><PartyPopper size={26} /></span>
                    <h3>Todo tu equipo tiene coordinador</h3>
                    <p>No queda nadie por repartir. Si RRHH retira a un coordinador, su gente aparecerá aquí.</p>
                </div>
            );
        } else if (lista.length === 0) {
            cuerpo = (
                <div className="co-vacio">
                    <span className="co-vacio-ico"><Users size={26} /></span>
                    <h3>{hayFiltro ? 'Nadie de este grupo coincide con los filtros' : 'Aún no tiene gente a cargo'}</h3>
                    <p>{hayFiltro ? 'Quita la búsqueda o el filtro de campaña para ver a todos.' : 'Cuando le pases personas desde otro grupo, aparecerán aquí.'}</p>
                    {!hayFiltro && grupo.tipo === 'coord' && (
                        <button type="button" className="co-btn" onClick={() => elegirParaPasarle(grupo)}>Elegir personas para pasarle</button>
                    )}
                </div>
            );
        } else {
            cuerpo = (
                <ul className="co-personas">
                    {lista.map((p) => {
                        const marcada = seleccion.has(p.id);
                        const nombre = nombrePropio(p.nombre);
                        return (
                            <li key={p.id} className={`co-persona ${marcada ? 'is-sel' : ''}`}>
                                <input type="checkbox" className="co-check" checked={marcada} disabled={Boolean(p.programado)} onChange={() => alternar(p.id)}
                                    aria-label={p.programado ? `${nombre} ya tiene un cambio programado` : `Elegir a ${nombre}`} />
                                <span className="co-avatar">{iniciales(nombre)}</span>
                                <span style={{ minWidth: 0 }}>
                                    <span className="co-persona-nombre">{nombre}</span>
                                    <span className="co-persona-cc">CC {p.cedula}</span>
                                </span>
                                <span className="co-meta"><Campania nombre={p.campania} color={colorDe(p.campania_id)} /><span className="co-cc">{p.centro_costo}</span></span>
                                <span className="co-persona-accion">
                                    {p.programado ? (
                                        <span className="co-chip co-chip--warn"><CalendarClock size={12} /> Pasa a {nombrePropio(p.programado.jefe_nuevo || '')} · {fechaCorta(p.programado.fecha_efectiva)}</span>
                                    ) : (
                                        <button type="button" className="co-btn" onClick={() => abrirModal([p])} aria-label={`Cambiar el coordinador de ${nombre}`}>
                                            <ArrowLeftRight size={14} /> Cambiar
                                        </button>
                                    )}
                                </span>
                            </li>
                        );
                    })}
                </ul>
            );
        }

        return (
            <>
                <div className="co-gente-head">
                    <div>
                        <h2>{grupo.titulo}</h2>
                        <div className="co-meta">{sub}</div>
                    </div>
                    {elegibles.length > 0 && (
                        <label className="co-elegir-todas">
                            <input type="checkbox" className="co-check" checked={todasMarcadas} onChange={() => alternarTodas(elegibles.map((p) => p.id), !todasMarcadas)} />
                            Elegir todas
                        </label>
                    )}
                </div>
                {cuerpo}
                <div className="co-nota"><ShieldCheck size={15} /> Solo cambia el coordinador. No cambia campaña, centro de costo, horario ni quién aprueba.</div>
            </>
        );
    };

    return (
        <div className="ai-content co-vista">
            <EncabezadoVista icono={Users} titulo="Coordinadores"
                subtitulo={`Reparte tu equipo entre coordinadores, hoy o desde una fecha${vista ? ` · ${plural(todas.length, 'persona', 'personas')}` : ''}`}>
                {vistaEquipo && <SelectorVistaEquipo />}
            </EncabezadoVista>

            <div aria-live="polite">
                {aviso && (
                    <div className="co-aviso co-aviso--ok" role="status">
                        <Check size={17} /><span>{aviso}</span>
                        <button type="button" onClick={() => setAviso(null)} aria-label="Cerrar aviso"><X size={16} /></button>
                    </div>
                )}
                {errorAccion && (
                    <div className="co-aviso co-aviso--error" role="alert">
                        <AlertCircle size={17} /><span>{errorAccion}</span>
                        <button type="button" onClick={() => setErrorAccion(null)} aria-label="Cerrar aviso"><X size={16} /></button>
                    </div>
                )}
            </div>

            {loading && !vista ? <Esqueleto /> : !vista ? (
                <div className="co-aviso co-aviso--error" role="alert">
                    <AlertCircle size={17} /><span>{errorCarga}</span>
                    <button type="button" className="co-btn" style={{ width: 'auto' }} onClick={cargar}>Reintentar</button>
                </div>
            ) : (
                <>
                    <Mosaicos>
                        <Mosaico color={TONO.info} icono={Users} valor={vista.coordinadores.length} label="Coordinadores" />
                        <Mosaico color={TONO.acento} icono={User} valor={todas.length} label="Personas" />
                        <Mosaico color={haySinCoordinador ? TONO.alerta : TONO.exito} icono={haySinCoordinador ? AlertCircle : Check}
                            valor={vista.sin_coordinador.length} label="Sin coordinador"
                            onClick={() => setGrupoSel(SIN)} title="Ver a quién falta repartir" />
                        <Mosaico color={totalProgramados ? TONO.alerta : TONO.suave} icono={CalendarClock} valor={totalProgramados} label="Programados"
                            onClick={totalProgramados ? () => progRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) : undefined}
                            title="Ir a los cambios programados" />
                    </Mosaicos>

                    {lotes.length > 0 && (
                        <section className="co-prog" ref={progRef} aria-labelledby="co-prog-titulo">
                            <div className="co-prog-head">
                                <h3 id="co-prog-titulo"><CalendarClock size={16} /> Cambios programados · {plural(totalProgramados, 'persona', 'personas')} en {plural(lotes.length, 'lote', 'lotes')}</h3>
                                <button type="button" className="co-btn" disabled={Boolean(cancelando)} onClick={() => cancelar(vista.programados.map((p) => p.id))}>
                                    {cancelando === idsTodos && <Loader2 size={14} className="animate-spin" />} Cancelar todos
                                </button>
                            </div>
                            {lotes.map((lote) => {
                                const ids = lote.map((p) => p.id);
                                return (
                                    <div key={lote[0].lote} className="co-prog-fila">
                                        <span className="co-prog-ico"><CalendarClock size={16} /></span>
                                        <div className="co-prog-txt">
                                            <strong>{lote.length === 1 ? '1 persona pasa' : `${lote.length} personas pasan`} a {nombrePropio(lote[0].jefe_nuevo || '')} el {fechaLarga(lote[0].fecha_efectiva)}</strong>
                                            <span>{lote.map((p) => nombrePropio(p.empleado || '')).join(', ')} · desde {origenLote(lote)}</span>
                                        </div>
                                        <button type="button" className="co-btn" disabled={Boolean(cancelando)} onClick={() => cancelar(ids)}>
                                            {cancelando === ids.join(',') && <Loader2 size={14} className="animate-spin" />} Cancelar
                                        </button>
                                    </div>
                                );
                            })}
                        </section>
                    )}

                    <div className="co-filtros">
                        <div className="co-buscar">
                            <Search size={15} />
                            <input type="search" className="ai-input" placeholder="Buscar por nombre o cédula…" value={busqueda}
                                onChange={(e) => setBusqueda(e.target.value)} aria-label="Buscar por nombre o cédula" />
                        </div>
                        <select className="ai-input" value={campania} onChange={(e) => setCampania(e.target.value)} aria-label="Campaña">
                            <option value="">Todas las campañas</option>
                            {campanias.map((nombre) => <option key={nombre} value={nombre}>{nombre}</option>)}
                        </select>
                        <button type="button" className="co-btn co-btn--suave"
                            onClick={() => { setBusqueda(''); setCampania(''); }} title={hayFiltro ? 'Quitar los filtros' : 'Ya ves todos los grupos'}>
                            Ver los {grupos.length} grupos
                        </button>
                        <span className="co-filtros-nota">Cambia solo el coordinador: campaña, centro de costo, horario y aprobador no se tocan</span>
                    </div>

                    <div className="co-main">
                        <section className="co-panel" aria-labelledby="co-rail-titulo">
                            <div className="co-panel-head">
                                <h2 id="co-rail-titulo"><SlidersHorizontal size={15} /> Cómo está repartido tu equipo</h2>
                                <small>Barra = carga vs. el mayor</small>
                            </div>
                            {sinGrupo && (
                                <button type="button" className={`co-sin ${haySinCoordinador ? '' : 'co-sin--ok'} ${grupoSel === SIN ? 'is-sel' : ''}`}
                                    onClick={() => setGrupoSel(SIN)} aria-pressed={grupoSel === SIN}>
                                    <span className="co-sin-ico">{haySinCoordinador ? <AlertCircle size={18} /> : <Check size={18} />}</span>
                                    <span className="co-sin-txt">
                                        <strong>{haySinCoordinador ? 'Sin coordinador' : 'Todo tu equipo tiene coordinador'}</strong>
                                        <span>{haySinCoordinador ? 'Falta repartir · elige y mueve' : 'No queda nadie por repartir'}</span>
                                        {elegidasDe(sinGrupo) > 0 && <em>{plural(elegidasDe(sinGrupo), 'elegida', 'elegidas')}</em>}
                                    </span>
                                    <span className="co-sin-num">{hayFiltro ? sinGrupo.visibles.length : sinGrupo.personas.length}</span>
                                </button>
                            )}
                            {coordsPorCampania.map(([nombreCampania, lista]) => (
                                <div key={nombreCampania}>
                                    <div className="co-seccion">Coordinadores · {nombreCampania}</div>
                                    <ul className="co-rail-lista">{lista.map((g) => filaRail(g))}</ul>
                                </div>
                            ))}
                            {formadores.length > 0 && (
                                <div>
                                    <div className="co-seccion">Con formador · en formación</div>
                                    <ul className="co-rail-lista">{formadores.map((g) => filaRail(g, true))}</ul>
                                </div>
                            )}
                        </section>

                        <section className="co-panel" aria-label="Gente del grupo elegido">{panelGente()}</section>
                    </div>
                    {elegidas.length > 0 && <div className="co-espacio-flotante" aria-hidden="true" />}
                </>
            )}

            {elegidas.length > 0 && !modal && (
                <div className="co-flotante" role="region" aria-label="Personas elegidas" aria-live="polite">
                    <p>
                        <strong>{plural(elegidas.length, 'persona elegida', 'personas elegidas')}</strong>
                        {' · de '}{listaNombres(gruposDeElegidas.length > 3 ? [...gruposDeElegidas.slice(0, 2), `${gruposDeElegidas.length - 2} grupos más`] : gruposDeElegidas)}
                    </p>
                    <button type="button" className="co-btn co-btn--sec" onClick={() => setSeleccion(new Set())}>Quitar selección</button>
                    <button type="button" className="co-btn co-btn--primario" onClick={() => abrirModal(elegidas)}>
                        <ArrowLeftRight size={15} /> Mover a otro coordinador
                    </button>
                </div>
            )}

            {modal && vista && (
                <ModalCambio
                    personas={modal.personas}
                    grupoDe={grupoDe}
                    coordinadores={vista.coordinadores}
                    colorDe={colorDe}
                    hoy={vista.hoy}
                    fechaMaxima={vista.fecha_maxima}
                    destinoInicial={modal.destinoInicial}
                    onClose={() => setModal(null)}
                    onHecho={hecho}
                />
            )}
        </div>
    );
};

export default CoordinadoresEquipo;
