import { useEffect, useSyncExternalStore } from 'react';
import { asistenciaService } from '../services/api';

// Empleados inhabilitados (backend migración 127, recursoshumanos §80): próximos a retirarse, pendientes por paz y
// salvo. Una sola consulta compartida por todas las pantallas de asistencia: Map users_company_id → inhabilitado_en.
const VIGENCIA_MS = 60000;
let mapa = new Map();
let cargadoEn = 0;
let pidiendo = null;
const oyentes = new Set();

function cargar() {
    if (pidiendo || Date.now() - cargadoEn < VIGENCIA_MS) return;
    pidiendo = asistenciaService.getInhabilitados()
        .then(({ data }) => {
            mapa = new Map((data?.inhabilitados || []).map((i) => [Number(i.users_company_id), i.inhabilitado_en]));
            cargadoEn = Date.now();
            oyentes.forEach((o) => o());
        })
        .catch(() => {})
        .finally(() => { pidiendo = null; });
}

const suscribir = (oyente) => { oyentes.add(oyente); return () => oyentes.delete(oyente); };
const leer = () => mapa;

/** Map de inhabilitados; se carga la primera vez y se refresca si tiene más de un minuto. */
export function useInhabilitados() {
    useEffect(() => { cargar(); }, []);
    return useSyncExternalStore(suscribir, leer);
}
