import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, AlertTriangle, RefreshCw } from 'lucide-react';
import { ESTADO, CLASE, fmtMin } from './formatoHx';

// Piezas compartidas de la vista de horas extra (backend asistencia.md §170).

/** Estado con ícono y texto: nunca solo el color. */
export const BadgeEstado = ({ estado }) => {
    const e = ESTADO[estado] || { label: estado };
    const Icono = e.icono;
    return (
        <span className={`hx-badge hx-e-${estado}`}>
            {Icono && <Icono size={12} strokeWidth={2.2} aria-hidden="true" />}{e.label}
        </span>
    );
};

/** Tramo de una hora extra: color de la clase, nombre corto y duración. */
export const Tramo = ({ clase, minutos }) => (
    <span className={`hx-tramo hx-c-${clase}`} title={CLASE[clase]?.nombre}>
        <i className="hx-punto" aria-hidden="true" />{CLASE[clase]?.corto || clase} {fmtMin(minutos)}
    </span>
);

export const Tramos = ({ tramos }) => (tramos?.length
    ? <span className="hx-tramos">{tramos.filter((t) => t.minutos > 0).map((t) => <Tramo key={t.clase} {...t} />)}</span>
    : <span className="hx-muted">—</span>);

/** Tooltip al pasar el mouse o enfocar: va en un portal para no quedar cortado por la tabla. */
export const Tip = ({ contenido, children, como = 'span', ...resto }) => {
    const ref = useRef(null);
    const [pos, setPos] = useState(null);
    const abrir = () => {
        const r = ref.current?.getBoundingClientRect();
        if (r) setPos({ top: r.bottom + 8, left: Math.max(8, Math.min(r.left + r.width / 2 - 140, window.innerWidth - 296)) });
    };
    return (
        React.createElement(como, { ref, onMouseEnter: abrir, onMouseLeave: () => setPos(null), onFocus: abrir, onBlur: () => setPos(null), ...resto },
            children,
            pos && contenido && createPortal(<div className="hx-tip" role="tooltip" style={pos}>{contenido}</div>, document.body))
    );
};

/** Menú flotante pegado a un botón; se cierra con clic afuera, Esc o al desplazar la página. */
function useMenu() {
    const btnRef = useRef(null);
    const menuRef = useRef(null);
    const [pos, setPos] = useState(null);
    useEffect(() => {
        if (!pos) return undefined;
        const fuera = (e) => { if (!btnRef.current?.contains(e.target) && !menuRef.current?.contains(e.target)) setPos(null); };
        const esc = (e) => { if (e.key === 'Escape') { setPos(null); btnRef.current?.focus(); } };
        const scroll = (e) => { if (!menuRef.current?.contains(e.target)) setPos(null); };
        document.addEventListener('mousedown', fuera);
        document.addEventListener('keydown', esc);
        window.addEventListener('scroll', scroll, true);
        return () => {
            document.removeEventListener('mousedown', fuera);
            document.removeEventListener('keydown', esc);
            window.removeEventListener('scroll', scroll, true);
        };
    }, [pos]);
    const alternar = () => {
        if (pos) return setPos(null);
        const r = btnRef.current.getBoundingClientRect();
        return setPos({ top: r.bottom + 4, left: Math.min(r.left, window.innerWidth - 350), minWidth: Math.max(240, r.width) });
    };
    return { btnRef, menuRef, pos, alternar, cerrar: () => setPos(null) };
}

/**
 * Selección múltiple con búsqueda. `opciones`: [{ id, nombre, detalle? }]; `valor`: array de ids (string).
 * Con `unico`, elige uno solo (Jefe).
 */
export const MultiSelect = ({ etiqueta, opciones, valor, onChange, todas = 'Todos', unico = false, buscar = true, id }) => {
    const m = useMenu();
    const [q, setQ] = useState('');
    const sel = new Set(valor.map(String));
    const nombres = opciones.filter((o) => sel.has(String(o.id))).map((o) => o.nombre);
    const texto = nombres.length === 0 ? todas : nombres.length === 1 ? nombres[0] : `${nombres.length} elegidos`;
    const visibles = q ? opciones.filter((o) => o.nombre.toLowerCase().includes(q.toLowerCase())) : opciones;
    const cambiar = (oid) => {
        const k = String(oid);
        if (unico) { onChange(sel.has(k) ? [] : [k]); m.cerrar(); return; }
        const s = new Set(sel);
        if (s.has(k)) s.delete(k); else s.add(k);
        onChange([...s]);
    };
    return (
        <label className="hx-campo" htmlFor={id}>
            <span>{etiqueta}</span>
            <button id={id} type="button" ref={m.btnRef} className={`hx-control ${nombres.length ? 'is-activo' : ''}`} onClick={m.alternar}
                aria-haspopup="listbox" aria-expanded={Boolean(m.pos)}>
                <span>{texto}</span><ChevronDown size={15} strokeWidth={1.75} aria-hidden="true" />
            </button>
            {m.pos && createPortal(
                <div className="hx-menu" ref={m.menuRef} style={m.pos} role="listbox" aria-label={etiqueta} aria-multiselectable={!unico}>
                    {buscar && opciones.length > 8 && (
                        <input type="search" autoFocus placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Buscar ${etiqueta}`} />
                    )}
                    {visibles.length === 0 && <p className="hx-muted" style={{ padding: 8, fontSize: 13 }}>Sin opciones</p>}
                    {visibles.map((o) => (
                        <label key={o.id}>
                            <input type={unico ? 'radio' : 'checkbox'} checked={sel.has(String(o.id))} onChange={() => cambiar(o.id)} />
                            <span style={{ flex: 1 }}>{o.nombre}</span>
                            {o.detalle != null && <span className="hx-muted" style={{ fontSize: 12 }}>{o.detalle}</span>}
                        </label>
                    ))}
                    {sel.size > 0 && (
                        <div className="hx-menu-pie">
                            <button type="button" className="hx-btn hx-btn--enlace" onClick={() => onChange([])}>Limpiar</button>
                            <button type="button" className="hx-btn hx-btn--enlace" onClick={m.cerrar}>Listo</button>
                        </div>
                    )}
                </div>, document.body)}
        </label>
    );
};

/** Botón con menú (p. ej. "Columnas", "Más filtros"). */
export const BotonMenu = ({ children, contenido, className = 'hx-btn hx-btn--sm', etiqueta }) => {
    const m = useMenu();
    return (
        <>
            <button type="button" ref={m.btnRef} className={className} onClick={m.alternar} aria-expanded={Boolean(m.pos)} aria-label={etiqueta}>{children}</button>
            {m.pos && createPortal(<div className="hx-menu" ref={m.menuRef} style={m.pos}>{contenido(m.cerrar)}</div>, document.body)}
        </>
    );
};

/** Error de un bloque: los demás bloques siguen válidos. */
export const ErrorBloque = ({ error, onReintentar }) => (
    <div className="hx-aviso hx-aviso--error" role="alert" style={{ margin: 14 }}>
        <AlertTriangle size={18} strokeWidth={1.9} aria-hidden="true" />
        <div style={{ flex: 1 }}>
            <b>No se pudo cargar este bloque.</b> {error?.mensaje || 'Intenta de nuevo en un momento.'}
            {error?.ref && <div style={{ fontSize: 12, opacity: 0.85 }}>Referencia: {error.ref}</div>}
        </div>
        {onReintentar && (
            <button type="button" className="hx-btn hx-btn--sm" onClick={onReintentar}><RefreshCw size={14} strokeWidth={1.9} /> Reintentar</button>
        )}
    </div>
);

export const Esqueleto = ({ alto = 16, ancho = '100%', style }) => <div className="hx-esq" style={{ height: alto, width: ancho, ...style }} aria-hidden="true" />;
