import React, { useEffect, useMemo, useState } from 'react';
import { Fingerprint, Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import { workforceHorarioService } from '../../services/api';
import { nombrePropio } from '../../utils/formatoRRHH';

// Biométrico de los días pasados que Workforce acaba de guardar (backend asistencia.md §155): el Gestor le pide a ZKBio,
// por el intermediario del molinete, las marcaciones de esas personas y días. Al staff (y a quien se mide por
// biométrico) le cuentan para la asistencia; a los agentes solo se les muestran, sin tocar su jornada. Corre en segundo
// plano: aquí se consulta su avance cada 2 segundos hasta que termina.

const RESULTADO = {
    registrado: { label: 'Cuenta para la asistencia', badge: 'ai-badge--success' },
    informativa: { label: 'Informativa (agente)', badge: 'ai-badge--info' },
    rechazado: { label: 'No se tomó', badge: 'ai-badge--warning' },
    ignorado: { label: 'No se tomó', badge: 'ai-badge--warning' },
    error: { label: 'Error', badge: 'ai-badge--danger' }
};
const ACCION = { entrada: 'entrada', salida: 'salida', cruce: 'cruce', entrada_extra: 'entrada a hora extra', fin_extra: 'fin de hora extra' };

const BiometricoDiasPasados = ({ id }) => {
    const [estado, setEstado] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() => {
        let vivo = true;
        let temporizador = null;
        const consultar = async () => {
            try {
                const { data } = await workforceHorarioService.getBiometricoDiasPasados(id);
                if (!vivo) return;
                setEstado(data);
                if (data.estado === 'en_curso') temporizador = setTimeout(consultar, 2000);
            } catch (e) {
                if (vivo) setError(e.response?.data?.message || 'No se pudo consultar el biométrico');
            }
        };
        consultar();
        return () => { vivo = false; clearTimeout(temporizador); };
    }, [id]);

    const filas = useMemo(() => estado?.detalle ?? [], [estado]);

    const descargar = () => {
        const hoja = XLSX.utils.json_to_sheet(filas.map((d) => ({
            'Cédula': d.cedula, Nombre: d.nombre, 'Campaña': d.campania, Fecha: d.fecha, Hora: d.hora,
            Departamento: d.departamento, Lector: d.lector, Resultado: RESULTADO[d.resultado]?.label || d.resultado,
            'En la jornada': d.accion ? ACCION[d.accion] || d.accion : '', Motivo: d.motivo || ''
        })));
        const libro = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(libro, hoja, 'Biométrico');
        XLSX.writeFile(libro, 'biometrico_dias_pasados.xlsx');
    };

    const caja = { border: '1px solid var(--border)', borderRadius: 8, padding: 12, marginBottom: 12 };
    if (error) return <div style={caja} className="ai-muted"><Fingerprint size={14} /> {error}</div>;
    if (!estado) return <div style={caja} className="ai-muted"><Fingerprint size={14} /> Consultando el biométrico…</div>;

    const enCurso = estado.estado === 'en_curso';
    return (
        <div style={caja}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <Fingerprint size={16} />
                <b>Registros del biométrico</b>
                {enCurso && <span className="ai-muted" style={{ fontSize: 13 }}>
                    · trayendo de ZKBio {estado.lecturas ? `(${estado.lecturas_hechas} de ${estado.lecturas} grupos)` : ''}…
                </span>}
                {!enCurso && filas.length > 0 && (
                    <button type="button" className="ai-btn ai-btn--secondary ai-btn--sm" onClick={descargar} style={{ marginLeft: 'auto' }}>
                        <Download size={14} /> Descargar ({filas.length})
                    </button>
                )}
            </div>
            {estado.estado === 'error' && <p style={{ margin: 0, fontSize: 13, color: 'var(--danger, #b91c1c)' }}>
                No se pudo traer el biométrico: {estado.mensaje}. Los horarios sí quedaron guardados; vuelve a guardarlos para intentarlo de nuevo.
            </p>}
            <p className="ai-muted" style={{ margin: 0, fontSize: 13 }}>
                {estado.de_los_dias} marcaciones de esos días
                {' · '}<b>{estado.registradas}</b> cuentan para la asistencia (staff y quien se mide por biométrico)
                {' · '}<b>{estado.informativas}</b> informativas de agentes (no cambian su jornada)
                {' · '}{estado.ya_estaban} ya estaban en el Gestor
                {estado.rechazadas + estado.errores > 0 && <> · {estado.rechazadas + estado.errores} no se tomaron</>}
                {estado.dias_cerrados > 0 && <> · {estado.dias_cerrados} días cerrados con el biométrico</>}
            </p>
            {!enCurso && estado.registradas > 0 && <p className="ai-muted" style={{ margin: '4px 0 0', fontSize: 12 }}>
                La verificación de abajo se hizo antes de traer el biométrico: para ver esos días ya actualizados, ábrelos en la trazabilidad o en el histórico.
            </p>}
            {filas.length > 0 && (
                <div style={{ maxHeight: 220, overflowY: 'auto', marginTop: 8 }}>
                    <table className="ai-table ai-table--dense">
                        <thead><tr><th>Persona</th><th>Fecha</th><th>Hora</th><th>Departamento</th><th>Resultado</th></tr></thead>
                        <tbody>
                            {filas.slice(0, 300).map((d, i) => (
                                <tr key={`${d.cedula}-${d.fecha}-${d.hora}-${i}`}>
                                    <td>{d.nombre ? nombrePropio(d.nombre) : d.cedula}</td>
                                    <td className="ai-num">{d.fecha}</td>
                                    <td className="ai-num">{d.hora}</td>
                                    <td>{d.departamento || '—'}</td>
                                    <td>
                                        <span className={`ai-badge ${RESULTADO[d.resultado]?.badge || 'ai-badge--neutral'}`}>{RESULTADO[d.resultado]?.label || d.resultado}</span>
                                        {d.accion && <span className="ai-muted" style={{ fontSize: 11 }}> · {ACCION[d.accion] || d.accion}</span>}
                                        {d.motivo && <span className="ai-muted" style={{ fontSize: 11 }}> · {d.motivo}</span>}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {filas.length > 300 && <p className="ai-muted" style={{ fontSize: 12, margin: 0 }}>Se ven 300 de {filas.length}; descarga el Excel para ver todas.</p>}
                </div>
            )}
        </div>
    );
};

export default BiometricoDiasPasados;
