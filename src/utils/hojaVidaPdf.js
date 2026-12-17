import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import logoUrl from '../assets/asiste-ui/asiste-logo-documentos.png';
import {
    CAMPO_HISTORIAL,
    ESTADO_SOLICITUD,
    NOMBRE_TIPO_ACTIVO,
    TIPO_MANTENIMIENTO,
    formatoFecha,
    textoAlerta,
    textoEstado
} from './mantenimientoActivos';

// Identidad de documentos de Asiste Ing (identidad-documentos/README.md en la raíz del proyecto):
// logo, esquinas azules en degradado, títulos con línea azul, cajas de aviso/información y pie azul.
// Las fuentes base de jsPDF solo traen Latin-1: nada de flechas ni emojis en el texto.
const C = {
    azul: [27, 94, 168],        // #1B5EA8 títulos, líneas, caja info
    azulMedio: [21, 114, 182],  // #1572B6 pie de página
    azulOscuro: [27, 84, 163],  // #1B54A3 inicio del degradado
    cian: [4, 174, 209],        // #04AED1 fin del degradado
    texto: [28, 35, 48],        // #1C2330
    apagado: [91, 100, 117],    // #5B6475
    fondoTh: [243, 245, 249],   // #F3F5F9
    borde: [217, 222, 231],     // #D9DEE7
    avisoBorde: [183, 121, 31], // #B7791F
    avisoFondo: [251, 241, 225],// #FBF1E1
    infoFondo: [230, 241, 250]  // #E6F1FA
};

// Carta en mm, márgenes de la plantilla (18 mm arriba/abajo, 16 mm a los lados).
const MARGEN_X = 16;
const MARGEN_Y = 18;
const TOPE_INTERIOR = 24; // páginas 2+: debajo del logo de la esquina
const LOGO_PROPORCION = 360 / 386; // ancho / alto del PNG

const v = (x) => (x === null || x === undefined || x === '' ? '—' : String(x));

const mezclar = (a, b, t) => a.map((c, i) => Math.round(c + (b[i] - c) * t));

/** Color del degradado de la esquina en la posición t (0 = esquina, 0.5 = borde del triángulo). */
function colorDegradado(t) {
    if (t <= 0.3) return mezclar(C.azulOscuro, C.azulMedio, t / 0.3);
    return mezclar(C.azulMedio, C.cian, (t - 0.3) / 0.2);
}

/**
 * Esquina azul en degradado (linear-gradient 135deg ... transparent 50%): un triángulo pegado a la
 * esquina, dibujado en franjas de la más clara (borde) a la más oscura (vértice).
 * @param {'sup-izq'|'inf-der'} cual
 */
function dibujarEsquina(doc, cual) {
    const W = doc.internal.pageSize.getWidth();
    const H = doc.internal.pageSize.getHeight();
    const ancho = MARGEN_X;
    const alto = MARGEN_Y;
    const franjas = 48;
    for (let i = franjas; i >= 1; i--) {
        const f = i / franjas; // 1 = triángulo completo
        doc.setFillColor(...colorDegradado(f / 2));
        const a = ancho * f;
        const h = alto * f;
        if (cual === 'sup-izq') doc.triangle(0, 0, a, 0, 0, h, 'F');
        else doc.triangle(W, H, W - a, H, W, H - h, 'F');
    }
}

let logoCache = null;
async function cargarLogo() {
    if (logoCache) return logoCache;
    try {
        const resp = await fetch(logoUrl);
        const blob = await resp.blob();
        logoCache = await new Promise((ok, falla) => {
            const lector = new FileReader();
            lector.onload = () => ok(lector.result);
            lector.onerror = falla;
            lector.readAsDataURL(blob);
        });
    } catch {
        return null; // sin logo el documento igual sale
    }
    return logoCache;
}

/**
 * Arma la hoja de vida en PDF con la identidad de Asiste Ing.
 * @param {object} hoja  respuesta de GET /api/activos-tecnico/:id/hoja-vida (data)
 * @param {string} generadoPor nombre del usuario que descarga
 * @param {string|null} logo PNG en data URL (o null para omitirlo)
 * @returns {jsPDF}
 */
export function construirHojaVidaPdf(hoja, generadoPor, logo) {
    const { activo, alerta, mantenimientos, traslados, cambios, solicitudesBaja } = hoja;
    const doc = new jsPDF({ unit: 'mm', format: 'letter' });
    const W = doc.internal.pageSize.getWidth();
    const H = doc.internal.pageSize.getHeight();
    const anchoUtil = W - MARGEN_X * 2;
    const tipoNombre = NOMBRE_TIPO_ACTIVO[activo.tipo_activo] || v(activo.tipo_activo);

    const fuente = (estilo, tam, color = C.texto) => {
        doc.setFont('helvetica', estilo);
        doc.setFontSize(tam);
        doc.setTextColor(...color);
    };

    // ── Encabezado de marca (primera página): logo + nombre del área ──
    let y = MARGEN_Y;
    const altoLogo = 22;
    if (logo) doc.addImage(logo, 'PNG', MARGEN_X, y, altoLogo * LOGO_PROPORCION, altoLogo);
    fuente('bold', 9, C.azul);
    doc.text('INVENTARIO TÉCNICO', MARGEN_X + (logo ? altoLogo * LOGO_PROPORCION + 5 : 0), y + altoLogo / 2 + 1.2, { charSpace: 0.7 });
    y += altoLogo + 9;

    // ── Título y subtítulo ──
    fuente('bold', 18);
    doc.text('Hoja de vida del equipo', MARGEN_X, y);
    y += 6.5;
    fuente('normal', 10, C.apagado);
    const subtitulo = doc.splitTextToSize(
        [activo.numero_placa, tipoNombre, activo.marca_modelo].filter(Boolean).join('  ·  '),
        anchoUtil
    );
    doc.text(subtitulo, MARGEN_X, y);
    y += subtitulo.length * 4.6 + 3;

    // ── Datos del documento (tres columnas) ──
    const meta = [
        ['Documento generado', formatoFecha(hoja.generadoEn)],
        ['Generado por', v(generadoPor)],
        ['Estado del equipo', textoEstado(activo.estado)]
    ];
    const anchoMeta = anchoUtil / 3;
    let altoMeta = 0;
    meta.forEach(([label, valor], i) => {
        const x = MARGEN_X + i * anchoMeta;
        fuente('bold', 9);
        doc.text(label, x, y);
        fuente('normal', 9, C.apagado);
        const lineas = doc.splitTextToSize(valor, anchoMeta - 4);
        doc.text(lineas, x, y + 4.4);
        altoMeta = Math.max(altoMeta, 4.4 + lineas.length * 4);
    });
    y += altoMeta + 4;

    // ── Cajas de aviso (ámbar) e información (azul) ──
    const caja = (tipo, negrita, textoCaja) => {
        const esAviso = tipo === 'aviso';
        fuente('bold', 9);
        const anchoNegrita = doc.getTextWidth(`${negrita} `);
        const lineas = doc.splitTextToSize(`${negrita} ${textoCaja}`, anchoUtil - 7);
        const alto = lineas.length * 4.1 + 5;
        doc.setFillColor(...(esAviso ? C.avisoFondo : C.infoFondo));
        doc.rect(MARGEN_X, y, anchoUtil, alto, 'F');
        doc.setFillColor(...(esAviso ? C.avisoBorde : C.azul));
        doc.rect(MARGEN_X, y, 1, alto, 'F');
        // Primera línea: la parte en negrita y el resto normal; las siguientes, normales.
        const yTexto = y + 5.6;
        doc.text(negrita, MARGEN_X + 3.5, yTexto);
        fuente('normal', 9);
        const resto = doc.splitTextToSize(textoCaja, anchoUtil - 7 - anchoNegrita);
        doc.text(resto[0] || '', MARGEN_X + 3.5 + anchoNegrita, yTexto);
        if (resto.length > 1) {
            const siguientes = doc.splitTextToSize(resto.slice(1).join(' '), anchoUtil - 7);
            doc.text(siguientes, MARGEN_X + 3.5, yTexto + 4.1);
        }
        y += alto + 3;
    };

    if (alerta) {
        const detalle = textoAlerta(alerta) + (alerta.deRegistroAnterior ? ', según una nota de mantenimiento anterior.' : '.');
        if (alerta.nivel === 'rojo') caja('aviso', 'Mantenimiento preventivo urgente:', `${detalle} Han pasado 6 meses o más.`);
        else if (alerta.nivel === 'naranja') caja('aviso', 'Mantenimiento preventivo próximo:', `${detalle} Han pasado 3 meses o más.`);
        else if (alerta.nivel === 'al_dia') caja('info', 'Mantenimiento preventivo al día:', detalle);
        else caja('info', 'Sin mantenimiento registrado:', 'este equipo todavía no tiene mantenimientos preventivos en el sistema.');
    }

    // ── Secciones numeradas con línea azul ──
    let numero = 0;
    const titulo = (texto) => {
        if (y > H - MARGEN_Y - 32) { // el título no queda solo al final de la página
            doc.addPage();
            y = TOPE_INTERIOR;
        } else {
            y += 4;
        }
        numero += 1;
        fuente('bold', 12.5);
        doc.text(`${numero}. ${texto}`, MARGEN_X, y + 4.5);
        doc.setDrawColor(...C.azul);
        doc.setLineWidth(0.7);
        doc.line(MARGEN_X, y + 6.6, W - MARGEN_X, y + 6.6);
        y += 9.5;
    };
    const tabla = (opciones) => {
        autoTable(doc, {
            startY: y,
            theme: 'plain',
            margin: { left: MARGEN_X, right: MARGEN_X, top: TOPE_INTERIOR, bottom: MARGEN_Y + 2 },
            styles: {
                font: 'helvetica',
                fontSize: 8.8,
                textColor: C.texto,
                cellPadding: { top: 1.5, bottom: 1.5, left: 2, right: 2 },
                lineColor: C.borde,
                lineWidth: { bottom: 0.25 },
                overflow: 'linebreak',
                valign: 'top'
            },
            headStyles: { fillColor: C.fondoTh, textColor: C.texto, fontStyle: 'bold' },
            ...opciones
        });
        y = doc.lastAutoTable.finalY + 3;
    };
    const vacio = (texto) => {
        fuente('italic', 9, C.apagado);
        doc.text(texto, MARGEN_X, y + 3);
        y += 7;
    };

    titulo('Datos del equipo');
    const etiqueta = { textColor: C.apagado, cellWidth: 30 };
    tabla({
        body: [
            ['Placa', v(activo.numero_placa), 'Tipo', tipoNombre],
            ['Marca / modelo', v(activo.marca_modelo), 'Serie', v(activo.numero_serie_fabricante)],
            ['Ubicación', v(activo.ubicacion), 'Site', v(activo.site)],
            ['Puesto', v(activo.puesto), 'Asignado a', v(activo.asignado)],
            ['Responsable', v(activo.responsable), 'Estado', textoEstado(activo.estado)],
            ['Clasificación', v(activo.clasificacion), 'Fecha de compra', formatoFecha(activo.fecha_compra, false)]
        ],
        columnStyles: { 0: etiqueta, 2: etiqueta }
    });

    titulo('Componentes actuales');
    tabla({
        head: [['CPU / Procesador', 'Memoria RAM', 'Almacenamiento', 'Sistema operativo']],
        body: [[v(activo.cpu_procesador), v(activo.memoria_ram), v(activo.almacenamiento), v(activo.sistema_operativo)]]
    });

    titulo(`Mantenimientos (${mantenimientos.length})`);
    if (mantenimientos.length === 0) {
        vacio('Sin mantenimientos registrados.');
    } else {
        tabla({
            head: [['Fecha', 'Tipo', 'Trabajo realizado', 'Componentes en ese momento', 'Realizado por']],
            body: mantenimientos.map((m) => [
                formatoFecha(m.fecha),
                TIPO_MANTENIMIENTO[m.tipo] || m.tipo,
                [m.tareas.join(', '), m.descripcion].filter(Boolean).join('\n') || '—',
                m.componentes
                    ? [m.componentes.cpu_procesador, m.componentes.memoria_ram, m.componentes.almacenamiento, m.componentes.sistema_operativo]
                        .filter(Boolean).join(' / ') || '—'
                    : '—',
                v(m.realizadoPor)
            ]),
            columnStyles: { 0: { cellWidth: 24 }, 1: { cellWidth: 22 }, 4: { cellWidth: 30 } }
        });
    }

    titulo(`Traslados de puesto (${traslados.length})`);
    if (traslados.length === 0) {
        vacio('Sin traslados registrados.');
    } else {
        tabla({
            head: [['Fecha', 'Cambio', 'Antes', 'Después', 'Por']],
            body: traslados.map((t) => [formatoFecha(t.fecha), CAMPO_HISTORIAL[t.campo] || t.campo, v(t.valorAnterior), v(t.valorNuevo), v(t.modificadoPor)]),
            columnStyles: { 0: { cellWidth: 24 }, 1: { cellWidth: 22 }, 4: { cellWidth: 30 } }
        });
    }

    titulo(`Cambios de componentes y estado (${cambios.length})`);
    if (cambios.length === 0) {
        vacio('Sin cambios registrados.');
    } else {
        tabla({
            head: [['Fecha', 'Campo', 'Antes', 'Después', 'Por']],
            body: cambios.map((c) => [
                formatoFecha(c.fecha),
                CAMPO_HISTORIAL[c.campo] || c.campo,
                c.campo === 'estado' ? textoEstado(c.valorAnterior) : v(c.valorAnterior),
                c.campo === 'estado' ? textoEstado(c.valorNuevo) : v(c.valorNuevo),
                v(c.modificadoPor)
            ]),
            columnStyles: { 0: { cellWidth: 24 }, 1: { cellWidth: 22 }, 4: { cellWidth: 30 } }
        });
    }

    if (solicitudesBaja.length > 0) {
        titulo(`Solicitudes de baja (${solicitudesBaja.length})`);
        tabla({
            head: [['Fecha', 'Observación', 'Solicitó', 'Resultado', 'Resolvió', 'Comentario']],
            body: solicitudesBaja.map((s) => [
                formatoFecha(s.fechaSolicitud),
                v(s.motivo),
                v(s.solicitadoPor),
                ESTADO_SOLICITUD[s.estado] || s.estado,
                s.resueltoPor ? `${s.resueltoPor}\n${formatoFecha(s.fechaResolucion)}` : '—',
                v(s.comentario)
            ]),
            columnStyles: { 0: { cellWidth: 24 } }
        });
    }

    // ── En cada página: esquinas, logo (desde la 2.ª) y pie ──
    const paginas = doc.internal.getNumberOfPages();
    for (let i = 1; i <= paginas; i++) {
        doc.setPage(i);
        dibujarEsquina(doc, 'sup-izq');
        dibujarEsquina(doc, 'inf-der');
        if (i > 1 && logo) {
            const alto = 12;
            doc.addImage(logo, 'PNG', W - MARGEN_X - alto * LOGO_PROPORCION, 4, alto * LOGO_PROPORCION, alto);
        }
        fuente('normal', 7.5, C.azulMedio);
        doc.text(`ASISTE ING S.A.S  ·  Hoja de vida ${activo.numero_placa}`, MARGEN_X, H - 9, { charSpace: 0.25 });
        fuente('normal', 8, C.azulMedio);
        doc.text(`Página ${i} de ${paginas}`, W - MARGEN_X - 4, H - 9, { align: 'right' });
    }

    return doc;
}

/** Descarga la hoja de vida del equipo en PDF. */
export async function descargarHojaVidaPdf(hoja, generadoPor) {
    const logo = await cargarLogo();
    construirHojaVidaPdf(hoja, generadoPor, logo).save(`hoja-de-vida-${hoja.activo.numero_placa}.pdf`);
}
