import React, { useEffect, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import { workforceHorarioService } from '../../services/api';
import { nombrePropio } from '../../utils/formatoRRHH';

// Alerta de Workforce (backend asistencia.md §150): empleados contratados que en el biométrico (ZKBio) están en un
// departamento que no les corresponde —VISITANTES—, según su última marcación de los últimos días. Su asistencia se lee
// igual por la cédula; el aviso es para reportarlo al área encargada del biométrico y que los pase a su departamento.
// Desaparece solo cuando su siguiente marcación llega desde el departamento correcto.

const fechaHora = (v) => new Date(v).toLocaleString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

const AlertaAreaBiometrico = () => {
    const [datos, setDatos] = useState(null);
    const [abierta, setAbierta] = useState(false);

    useEffect(() => {
        workforceHorarioService.getAlertasAreaBiometrico()
            .then(({ data }) => setDatos(data))
            .catch(() => setDatos(null));
    }, []);

    const personas = datos?.personas || [];
    if (personas.length === 0) return null;

    const descargar = () => {
        const hoja = XLSX.utils.json_to_sheet(personas.map((p) => ({
            'Cédula': p.cedula, Nombre: p.nombre, Cargo: p.cargo, 'Campaña': p.campania, 'Centro de costo': p.centro_costo,
            'Jefe inmediato': p.jefe_inmediato || '', 'Departamento en el biométrico': p.departamento,
            Marcaciones: p.marcaciones, 'Días': p.dias, 'Última marcación': fechaHora(p.ultima),
            'Se mide por': p.afecta_asistencia ? 'Biométrico' : 'AsisLock'
        })));
        const libro = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(libro, hoja, 'Departamento errado');
        XLSX.writeFile(libro, 'biometrico_departamento_errado.xlsx');
    };

    return (
        <div className="ai-panel" style={{ borderLeft: '4px solid var(--warning)', background: 'var(--warning-soft)', padding: '12px 16px', marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <AlertTriangle size={18} strokeWidth={2} style={{ color: 'var(--warning)' }} aria-hidden="true" />
                <span style={{ flex: 1, minWidth: 260 }}>
                    <b>{personas.length} {personas.length === 1 ? 'persona contratada marca' : 'personas contratadas marcan'}</b> en el biométrico
                    en un departamento que no les corresponde ({datos.areas.join(', ')}). Su asistencia se toma igual por la cédula;
                    repórtalo al área encargada del biométrico para que las pase a su departamento.
                </span>
                <button type="button" className="ai-btn ai-btn--secondary ai-btn--sm" onClick={descargar}><Download size={14} /> Excel</button>
                <button type="button" className="ai-btn ai-btn--secondary ai-btn--sm" onClick={() => setAbierta(!abierta)} aria-expanded={abierta}>
                    {abierta ? <ChevronUp size={14} /> : <ChevronDown size={14} />} {abierta ? 'Ocultar' : 'Ver quiénes'}
                </button>
            </div>
            {abierta && (
                <table className="ai-table ai-table--dense" style={{ marginTop: 10 }}>
                    <thead><tr><th>Persona</th><th>Cargo · centro de costo</th><th>Departamento</th><th>Marcaciones</th><th>Última</th><th>Se mide por</th></tr></thead>
                    <tbody>
                        {personas.map((p) => (
                            <tr key={p.users_company_id}>
                                <td style={{ whiteSpace: 'normal' }}>{nombrePropio(p.nombre)}<div className="ai-muted" style={{ fontSize: 12 }}>{p.cedula}</div></td>
                                <td style={{ whiteSpace: 'normal' }}>{p.cargo || '—'}<div className="ai-muted" style={{ fontSize: 12 }}>{p.centro_costo || '—'}{p.jefe_inmediato ? ` · jefe: ${nombrePropio(p.jefe_inmediato)}` : ''}</div></td>
                                <td><span className="ai-badge ai-badge--warning">{p.departamento}</span></td>
                                <td className="ai-num">{p.marcaciones} en {p.dias} {p.dias === 1 ? 'día' : 'días'}</td>
                                <td className="ai-num" style={{ whiteSpace: 'nowrap' }}>{fechaHora(p.ultima)}</td>
                                <td title={p.afecta_asistencia ? 'Su asistencia sale del biométrico' : 'Su asistencia sale de AsisLock; el biométrico es informativo'}>
                                    {p.afecta_asistencia ? 'Biométrico' : 'AsisLock'}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </div>
    );
};

export default AlertaAreaBiometrico;
