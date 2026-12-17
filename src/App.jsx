import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';

import Login from './components/Login';
import Layout from './components/Layout';
import AnonymousLayout from './components/AnonymousLayout';
import AnonymousChat from './components/AnonymousChat';
import Dashboard from './components/Dashboard';
import CreateIncident from './components/incidents/CreateIncident';
import IncidentsSupervision from './components/incidents/IncidentsSupervision';
import PendingIncidents from './components/incidents/PendingIncidents';
import MyIncidents from './components/incidents/MyIncidents';
import ApprovedIncidents from './components/incidents/ApprovedIncidents';
import ReturnedIncidents from './components/incidents/ReturnedIncidents';
import MyIncidentsSupervision from './components/incidents/MyIncidentsSupervision';
import MyReports from './components/incidents/MyReports';
import UserManagement from './components/UserManagement';
import WorkstationManagement from './components/WorkstationManagement';
import Analytics from './components/Analytics';
import Tecnicos from './components/Tecnicos';
import AssetManagement from './components/AssetManagement';
import AssetLayout from './components/AssetLayout';
import AssetInventory from './components/AssetInventory';
import AssetCharts from './components/AssetCharts';
import ScriptParser from './components/ScriptParser';
import TecnicoInventarioLayout from './components/TecnicoInventarioLayout';
import TecnicoInventarioEdicion from './components/TecnicoInventarioEdicion';
import EmpleadosAware from './components/EmpleadosAware';
import AssetComponentHistory from './components/AssetComponentHistory';
import DirectivoFinancieroLayout from './components/DirectivoFinancieroLayout';
import DirectivoDashboard from './components/DirectivoDashboard';
import AgentManagement from './components/AgentManagement';
import RedMaestra from './components/redMaestra/RedMaestra';
import Disenos from './components/Disenos';
import RecursosHumanosLayout from './components/RecursosHumanosLayout';
import CambiarPasswordObligatorio from './components/CambiarPasswordObligatorio';
import NovedadesRRHH from './components/NovedadesRRHH';
import Traspasos from './components/Traspasos';
import CatalogoCargos from './components/CatalogoCargos';
import PasivoVacacional from './components/PasivoVacacional';
import PersonalLaboral from './components/PersonalLaboral';
import ContratacionHydra from './components/contratacionHydra/ContratacionHydra';
import LoteHydra from './components/contratacionHydra/LoteHydra';
import AsistenciaLayout from './components/asistencia/AsistenciaLayout';
import MiJornada from './components/asistencia/MiJornada';
import MiHorario from './components/asistencia/MiHorario';
import MiTrazabilidad from './components/asistencia/MiTrazabilidad';
import MisEstadisticas from './components/asistencia/MisEstadisticas';
import HorasExtra from './components/asistencia/HorasExtra';
import EquipoAsistencia from './components/asistencia/EquipoAsistencia';
import MonitorEquipo from './components/asistencia/MonitorEquipo';
import EquipoMensual from './components/asistencia/EquipoMensual';
import TrazabilidadEmpleado from './components/asistencia/TrazabilidadEmpleado';
import GestionHorarios from './components/asistencia/GestionHorarios';
import ReporteHorasExtra from './components/asistencia/ReporteHorasExtra';
import CambiosTurno from './components/asistencia/CambiosTurno';
import NovedadesEquipo from './components/asistencia/NovedadesEquipo';
import RetirosEquipo from './components/asistencia/RetirosEquipo';
import PersonalEquipo from './components/asistencia/PersonalEquipo';
import CoordinadoresEquipo from './components/asistencia/CoordinadoresEquipo';
import ReportesHorasExtra from './components/financiera/ReportesHorasExtra';
import AsistenciaMensualFinanciera from './components/financiera/AsistenciaMensual';
import HorariosWorkforce from './components/workforce/HorariosWorkforce';
import EstadoBiometrico from './components/workforce/EstadoBiometrico';
import HomeFinanciera from './components/financiera/HomeFinanciera';

// Financiera entra por las mismas pantallas y layout que RRHH (asistencia.md §32).
// SST usa el mismo layout que RRHH, con su propio menú (Contratación Hydra y su asistencia).
// Workforce (migración 114, recursoshumanos §65) también, con su menú de consulta.
const esRRHH = (role) => role === 'recursosHumanos' || role === 'financiera' || role === 'sst' || role === 'workforce';

// Componente para determinar el layout según el rol
const LayoutWrapper = ({ children }) => {
  const { user } = useAuth();
  const location = useLocation();

  if (user?.role === 'anonimo') {
    return <AnonymousLayout>{children}</AnonymousLayout>;
  }

  if (user?.role === 'gestorActivos') {
    return <AssetLayout>{children}</AssetLayout>;
  }

  if (user?.role === 'tecnicoInventario') {
    return <TecnicoInventarioLayout>{children}</TecnicoInventarioLayout>;
  }

  if (user?.role === 'directivoFinanciero') {
    return <DirectivoFinancieroLayout>{children}</DirectivoFinancieroLayout>;
  }

  // RRHH ve su propia asistencia con su cuenta (asistencia.md §19): esas pantallas usan el
  // layout de asistencia, con un enlace de vuelta a Recursos Humanos.
  if (esRRHH(user?.role) && location.pathname.startsWith('/asistencia')) {
    return <AsistenciaLayout>{children}</AsistenciaLayout>;
  }

  if (esRRHH(user?.role)) {
    return <RecursosHumanosLayout>{children}</RecursosHumanosLayout>;
  }

  if (user?.role === 'empleado' || user?.role === 'director_operaciones') {
    return <AsistenciaLayout>{children}</AsistenciaLayout>;
  }

  return <Layout>{children}</Layout>;
};

// Componente específico para usuarios anónimos
const AnonymousRoute = ({ children }) => {
  const { user, loading } = useAuth();
  
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }
  
  return user?.role === 'anonimo' ? children : <Navigate to="/dashboard" replace />;
};

// Componente para redirigir según el rol
const RedirectByRole = () => {
  const { user, isDirectorOperaciones, loading } = useAuth();
  
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }
  
  if (user?.role === 'anonimo') {
    return <Navigate to="/chat" replace />;
  }
  
  if (user?.role === 'gestorActivos') {
    return <Navigate to="/activos" replace />;
  }

  if (user?.role === 'tecnicoInventario') {
    return <Navigate to="/inventario-tecnico" replace />;
  }

  if (user?.role === 'directivoFinanciero') {
    return <Navigate to="/directivo" replace />;
  }

  if (user?.role === 'disenador') {
    return <Navigate to="/disenos" replace />;
  }

  if (user?.role === 'financiera') {
    return <Navigate to="/recursos-humanos/home" replace />;
  }

  if (user?.role === 'sst') {
    return <Navigate to="/recursos-humanos/contratacion-hydra" replace />;
  }

  if (user?.role === 'workforce') {
    return <Navigate to="/workforce" replace />;
  }

  if (esRRHH(user?.role)) {
    return <Navigate to="/recursos-humanos" replace />;
  }

  // Empleado con gente a cargo entra por la vista de equipo (asistencia.md §23).
  if (isDirectorOperaciones) {
    return <Navigate to="/operaciones" replace />;
  }

  if (user?.role === 'empleado') {
    return <Navigate to="/asistencia" replace />;
  }

  return <Navigate to="/dashboard" replace />;
};

// Componente que bloquea dashboard para anónimos
const DashboardRoute = () => {
  const { user, isDirectorOperaciones, loading } = useAuth();
  
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }
  
  if (user?.role === 'anonimo') {
    return <Navigate to="/chat" replace />;
  }
  
  if (user?.role === 'gestorActivos') {
    return <Navigate to="/activos" replace />;
  }

  if (user?.role === 'tecnicoInventario') {
    return <Navigate to="/inventario-tecnico" replace />;
  }

  if (user?.role === 'directivoFinanciero') {
    return <Navigate to="/directivo" replace />;
  }

  if (user?.role === 'disenador') {
    return <Navigate to="/disenos" replace />;
  }

  if (user?.role === 'financiera') {
    return <Navigate to="/recursos-humanos/home" replace />;
  }

  if (user?.role === 'sst') {
    return <Navigate to="/recursos-humanos/contratacion-hydra" replace />;
  }

  if (user?.role === 'workforce') {
    return <Navigate to="/workforce" replace />;
  }

  if (esRRHH(user?.role)) {
    return <Navigate to="/recursos-humanos" replace />;
  }

  // Empleado con gente a cargo entra por la vista de equipo (asistencia.md §23).
  if (isDirectorOperaciones) {
    return <Navigate to="/operaciones" replace />;
  }

  if (user?.role === 'empleado') {
    return <Navigate to="/asistencia" replace />;
  }

  return <Dashboard />;
};

// Componente que bloquea rutas para usuarios anónimos
const NonAnonymousRoute = ({ children }) => {
  const { user, loading } = useAuth();
  
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }
  
  if (user?.role === 'anonimo') {
    return <Navigate to="/chat" replace />;
  }
  
  return children;
};

// Componente para rutas protegidas
const ProtectedRoute = ({ children }) => {
  const { isAuthenticated, loading, debeCambiarPassword } = useAuth();
  const location = useLocation();
  
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }
  
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  // Con la contraseña inicial (cédula) no se entra a ninguna pantalla hasta cambiarla.
  if (debeCambiarPassword && location.pathname !== '/cambiar-password') {
    return <Navigate to="/cambiar-password" replace />;
  }
  return children;
};

// Componente para rutas que requieren rol de admin
const AdminRoute = ({ children }) => {
  const { isAdmin, loading } = useAuth();
  
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }
  
  if (!isAdmin) {
    return (
      <div className="text-center py-12">
        <h1 className="text-2xl font-bold text-gray-900 mb-4">Acceso Denegado</h1>
        <p className="text-gray-600">Solo los administradores pueden acceder a esta sección.</p>
      </div>
    );
  }

  return children;
};

// Vista de empleados de RRHH en solo lectura (/empleados-consulta): el admin por su rol, o
// cualquier usuario con el permiso ver_empleados_rrhh (migración 095). El bloqueo real de
// escritura está en el backend; esto solo decide quién ve la pantalla.
const EmpleadosConsultaRoute = ({ children }) => {
  const { canVerEmpleadosRrhh, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!canVerEmpleadosRrhh) {
    return (
      <div className="text-center py-12">
        <h1 className="text-2xl font-bold text-gray-900 mb-4">Acceso Denegado</h1>
        <p className="text-gray-600">No tienes permiso para ver esta sección.</p>
      </div>
    );
  }

  return children;
};

// Consulta de RRHH de la Directora de Gestión Humana (recursoshumanos §64): sale de su cargo, no del rol.
// Entra con su cédula, así que estas pantallas usan el layout del portal de asistencia.
const ConsultaRrhhRoute = ({ children }) => {
  const { canConsultarRrhh, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600"></div>
      </div>
    );
  }

  if (!canConsultarRrhh) {
    return (
      <div className="text-center py-12">
        <h1 className="text-2xl font-bold text-gray-900 mb-4">Acceso Denegado</h1>
        <p className="text-gray-600">No tienes permiso para ver esta sección.</p>
      </div>
    );
  }

  return children;
};

// Componente para rutas que requieren rol de gestorActivos
const GestorActivosRoute = ({ children }) => {
  const { isGestorActivos, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!isGestorActivos) {
    return (
      <div className="text-center py-12">
        <h1 className="text-2xl font-bold text-gray-900 mb-4">Acceso Denegado</h1>
        <p className="text-gray-600">Solo los gestores de activos pueden acceder a esta sección.</p>
      </div>
    );
  }

  return children;
};

// Componente para rutas que requieren rol de tecnicoInventario
const TecnicoInventarioRoute = ({ children }) => {
  const { isTecnicoInventario, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!isTecnicoInventario) {
    return (
      <div className="text-center py-12">
        <h1 className="text-2xl font-bold text-gray-900 mb-4">Acceso Denegado</h1>
        <p className="text-gray-600">Solo los técnicos de inventario pueden acceder a esta sección.</p>
      </div>
    );
  }

  return children;
};

// Componente para rutas que requieren rol de directivoFinanciero
const DirectivoFinancieroRoute = ({ children }) => {
  const { isDirectivoFinanciero, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600"></div>
      </div>
    );
  }

  if (!isDirectivoFinanciero) {
    return (
      <div className="text-center py-12">
        <h1 className="text-2xl font-bold text-gray-900 mb-4">Acceso Denegado</h1>
        <p className="text-gray-600">Solo los directivos financieros pueden acceder a esta sección.</p>
      </div>
    );
  }

  return children;
};

// Componente para rutas que requieren rol de recursosHumanos
// Solo el rol recursosHumanos, sin financiera: el catálogo de cargos (§61.4).
const SoloRecursosHumanosRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user?.role !== 'recursosHumanos') return <Navigate to="/recursos-humanos" replace />;
  return children;
};

const RecursosHumanosRoute = ({ children }) => {
  const { isRecursosHumanos, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!isRecursosHumanos) {
    return (
      <div className="text-center py-12">
        <h1 className="text-2xl font-bold text-gray-900 mb-4">Acceso Denegado</h1>
        <p className="text-gray-600">Solo Recursos Humanos puede acceder a esta sección.</p>
      </div>
    );
  }

  return children;
};

// Contratación Hydra: RRHH la completa y registra; SST marca los exámenes médicos (089).
const ContratacionHydraRoute = ({ children }) => {
  const { isRecursosHumanos, isSst, loading } = useAuth();
  if (loading) return null;
  if (!isRecursosHumanos && !isSst) return <Navigate to="/" replace />;
  return children;
};

// Home de financiera (asistencia.md §37): también lo ve el admin, desde su propio layout.
const HomeFinancieraRoute = ({ children }) => {
  const { isFinanciera, isAdmin, loading } = useAuth();
  if (loading) return null;
  if (!isFinanciera && !isAdmin) return <Navigate to="/" replace />;
  return children;
};

// Workforce (migración 114, recursoshumanos §65): consulta en solo lectura.
const WorkforceRoute = ({ children }) => {
  const { isWorkforce, loading } = useAuth();
  if (loading) return null;
  if (!isWorkforce) return <Navigate to="/" replace />;
  return children;
};

// Componente para rutas que requieren rol de financiera
const FinancieraRoute = ({ children }) => {
  const { isFinanciera, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!isFinanciera) {
    return (
      <div className="text-center py-12">
        <h1 className="text-2xl font-bold text-gray-900 mb-4">Acceso Denegado</h1>
        <p className="text-gray-600">Solo Financiera puede acceder a esta sección.</p>
      </div>
    );
  }

  return children;
};

// Componente para rutas que requieren rol de empleado
const EmpleadoRoute = ({ children }) => {
  const { isEmpleado, isRecursosHumanos, isSst, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600"></div>
      </div>
    );
  }

  if (!isEmpleado && !isRecursosHumanos && !isSst) {
    return (
      <div className="text-center py-12">
        <h1 className="text-2xl font-bold text-gray-900 mb-4">Acceso Denegado</h1>
        <p className="text-gray-600">Solo los empleados pueden acceder a esta sección.</p>
      </div>
    );
  }

  return children;
};

// Componente para rutas que requieren rol de director de operaciones
const DirectorOperacionesRoute = ({ children }) => {
  const { isDirectorOperaciones, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600"></div>
      </div>
    );
  }

  if (!isDirectorOperaciones) {
    return (
      <div className="text-center py-12">
        <h1 className="text-2xl font-bold text-gray-900 mb-4">Acceso Denegado</h1>
        <p className="text-gray-600">Solo el director de operaciones puede acceder a esta sección.</p>
      </div>
    );
  }

  return children;
};

// Componente placeholder para rutas que aún no están implementadas
const ComingSoon = ({ title }) => (
  <div className="text-center py-12">
    <h1 className="text-2xl font-bold text-gray-900 mb-4">{title}</h1>
    <p className="text-gray-600">Esta sección está en desarrollo...</p>
  </div>
);

function App() {
  return (
    <AuthProvider>
      <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <div className="min-h-screen bg-gray-50">
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/cambiar-password" element={<ProtectedRoute><CambiarPasswordObligatorio /></ProtectedRoute>} />
            
            {/* Ruta pública para crear activos desde script */}
            <Route path="/activos/script-parser" element={<ScriptParser />} />
            
            {/* Ruta específica para usuarios anónimos */}
            <Route path="/chat" element={
              <ProtectedRoute>
                <AnonymousRoute>
                  <AnonymousLayout>
                    <AnonymousChat />
                  </AnonymousLayout>
                </AnonymousRoute>
              </ProtectedRoute>
            } />
            
            <Route path="/" element={
              <ProtectedRoute>
                <LayoutWrapper />
              </ProtectedRoute>
            }>
              <Route index element={<RedirectByRole />} />
              <Route path="dashboard" element={<DashboardRoute />} />
              
              {/* Rutas de incidencias */}
              <Route path="incidents/create" element={<NonAnonymousRoute><CreateIncident /></NonAnonymousRoute>} />
              <Route path="incidents/pending" element={<NonAnonymousRoute><PendingIncidents /></NonAnonymousRoute>} />
              <Route path="incidents/my-incidents" element={<NonAnonymousRoute><MyIncidents /></NonAnonymousRoute>} />
              <Route path="incidents/supervision" element={<NonAnonymousRoute><IncidentsSupervision /></NonAnonymousRoute>} />
              <Route path="incidents/my-supervision" element={<NonAnonymousRoute><MyIncidentsSupervision /></NonAnonymousRoute>} />
              <Route path="incidents/my-reports" element={<NonAnonymousRoute><MyReports /></NonAnonymousRoute>} />
              <Route path="incidents/approved" element={<NonAnonymousRoute><ApprovedIncidents /></NonAnonymousRoute>} />
              <Route path="incidents/returned" element={<NonAnonymousRoute><ReturnedIncidents /></NonAnonymousRoute>} />
              
              {/* Rutas de gestión */}
              <Route path="users" element={<AdminRoute><UserManagement /></AdminRoute>} />
              <Route path="workstations" element={<AdminRoute><WorkstationManagement /></AdminRoute>} />
              <Route path="analytics" element={<AdminRoute><Analytics /></AdminRoute>} />
              <Route path="tecnicos" element={<AdminRoute><Tecnicos /></AdminRoute>} />
              <Route path="asset-history" element={<AdminRoute><AssetComponentHistory /></AdminRoute>} />
              {/* Consulta de empleados de RRHH para el admin (solo lectura: ficha + documentos). */}
              <Route path="empleados-consulta" element={<EmpleadosConsultaRoute><AgentManagement soloLectura /></EmpleadosConsultaRoute>} />
              {/* Directora de Gestión Humana: RRHH en solo lectura desde su portal (recursoshumanos §64) */}
              <Route path="gestion-humana" element={<ConsultaRrhhRoute><AgentManagement soloLectura consultaRrhh /></ConsultaRrhhRoute>} />
              <Route path="gestion-humana/novedades" element={<ConsultaRrhhRoute><NovedadesRRHH soloLectura /></ConsultaRrhhRoute>} />
              <Route path="gestion-humana/traspasos" element={<ConsultaRrhhRoute><Traspasos soloLectura /></ConsultaRrhhRoute>} />
              <Route path="gestion-humana/vacaciones" element={<ConsultaRrhhRoute><PasivoVacacional consultaRrhh /></ConsultaRrhhRoute>} />
              {/* Red Maestra de Claro: solo el admin. */}
              <Route path="red-maestra" element={<AdminRoute><RedMaestra /></AdminRoute>} />

              {/* Rutas de gestión de activos */}
              <Route path="activos" element={<GestorActivosRoute><AssetManagement /></GestorActivosRoute>} />
              <Route path="activos/inventario" element={<GestorActivosRoute><AssetInventory /></GestorActivosRoute>} />
              <Route path="activos/charts" element={<GestorActivosRoute><AssetCharts /></GestorActivosRoute>} />

              {/* Rutas de recursos humanos */}
              <Route path="recursos-humanos" element={<RecursosHumanosRoute><AgentManagement /></RecursosHumanosRoute>} />
              <Route path="recursos-humanos/novedades" element={<RecursosHumanosRoute><NovedadesRRHH /></RecursosHumanosRoute>} />
              <Route path="recursos-humanos/traspasos" element={<RecursosHumanosRoute><Traspasos /></RecursosHumanosRoute>} />
              <Route path="recursos-humanos/cargos" element={<SoloRecursosHumanosRoute><CatalogoCargos /></SoloRecursosHumanosRoute>} />
              <Route path="recursos-humanos/vacaciones" element={<RecursosHumanosRoute><PasivoVacacional /></RecursosHumanosRoute>} />
              <Route path="recursos-humanos/contratacion-hydra" element={<ContratacionHydraRoute><ContratacionHydra /></ContratacionHydraRoute>} />
              <Route path="recursos-humanos/contratacion-hydra/:id" element={<ContratacionHydraRoute><LoteHydra /></ContratacionHydraRoute>} />
              <Route path="recursos-humanos/home" element={<HomeFinancieraRoute><HomeFinanciera /></HomeFinancieraRoute>} />
              <Route path="recursos-humanos/reportes-horas-extra" element={<FinancieraRoute><ReportesHorasExtra /></FinancieraRoute>} />
              <Route path="recursos-humanos/asistencia-mensual" element={<FinancieraRoute><AsistenciaMensualFinanciera /></FinancieraRoute>} />
              {/* Tablero en vivo de la jornada de hoy de toda la empresa (asistencia.md §47). */}
              <Route path="recursos-humanos/asistencia-en-vivo" element={<FinancieraRoute><EquipoAsistencia financiera /></FinancieraRoute>} />
              {/* Todas las solicitudes de cambio de turno y su respuesta, solo lectura (asistencia.md §50). */}
              <Route path="recursos-humanos/cambios-turno" element={<FinancieraRoute><CambiosTurno financiera /></FinancieraRoute>} />
              {/* La trazabilidad por campaña quedó dentro del reporte de asistencia. */}
              <Route path="recursos-humanos/trazabilidad" element={<Navigate to="/recursos-humanos/asistencia-mensual" replace />} />
              <Route path="recursos-humanos/trazabilidad/:empleadoId" element={<FinancieraRoute><TrazabilidadEmpleado financiera /></FinancieraRoute>} />

              {/* Workforce: personal laboral, novedades, traspasos, pasivo, horas extra y novedades de asistencia, en solo lectura (§65) */}
              <Route path="workforce" element={<WorkforceRoute><PersonalLaboral /></WorkforceRoute>} />
              <Route path="workforce/novedades" element={<WorkforceRoute><NovedadesRRHH workforce /></WorkforceRoute>} />
              <Route path="workforce/traspasos" element={<WorkforceRoute><Traspasos workforce /></WorkforceRoute>} />
              <Route path="workforce/vacaciones" element={<WorkforceRoute><PasivoVacacional workforce /></WorkforceRoute>} />
              <Route path="workforce/asistencia" element={<WorkforceRoute><AsistenciaMensualFinanciera /></WorkforceRoute>} />
              <Route path="workforce/asistencia/trazabilidad/:empleadoId" element={<WorkforceRoute><TrazabilidadEmpleado financiera /></WorkforceRoute>} />
              <Route path="workforce/horarios" element={<WorkforceRoute><HorariosWorkforce /></WorkforceRoute>} />
              <Route path="workforce/biometrico" element={<WorkforceRoute><EstadoBiometrico /></WorkforceRoute>} />
              <Route path="workforce/horas-extra" element={<WorkforceRoute><ReportesHorasExtra /></WorkforceRoute>} />
              <Route path="workforce/novedades-asistencia" element={<WorkforceRoute><CambiosTurno financiera /></WorkforceRoute>} />

              {/* Rutas de técnico de inventario */}
              <Route path="inventario-tecnico" element={<TecnicoInventarioRoute><TecnicoInventarioEdicion /></TecnicoInventarioRoute>} />
              <Route path="inventario-tecnico/empleados" element={<TecnicoInventarioRoute><EmpleadosAware /></TecnicoInventarioRoute>} />

              {/* Rutas de diseños */}
              <Route path="disenos" element={<NonAnonymousRoute><Disenos /></NonAnonymousRoute>} />
              <Route path="disenos/completados" element={<NonAnonymousRoute><Disenos defaultFiltro="completado" /></NonAnonymousRoute>} />

              {/* Rutas de directivo financiero */}
              <Route path="directivo" element={<DirectivoFinancieroRoute><DirectivoDashboard /></DirectivoFinancieroRoute>} />
              <Route path="directivo/inventario" element={<DirectivoFinancieroRoute><DirectivoDashboard /></DirectivoFinancieroRoute>} />

              {/* Rutas de asistencia — empleado */}
              <Route path="asistencia" element={<EmpleadoRoute><MiJornada /></EmpleadoRoute>} />
              <Route path="asistencia/horario" element={<EmpleadoRoute><MiHorario /></EmpleadoRoute>} />
              <Route path="asistencia/trazabilidad" element={<EmpleadoRoute><MiTrazabilidad /></EmpleadoRoute>} />
              <Route path="asistencia/estadisticas" element={<EmpleadoRoute><MisEstadisticas /></EmpleadoRoute>} />
              <Route path="asistencia/horas-extra" element={<EmpleadoRoute><HorasExtra /></EmpleadoRoute>} />
              {/* Coordinadores: piden cambios de turno (asistencia.md §50). */}
              <Route path="asistencia/cambios-turno" element={<EmpleadoRoute><CambiosTurno /></EmpleadoRoute>} />
              {/* Coordinadores (jefe inmediato): consulta de su equipo, sin gestión (asistencia.md §57); "Hoy" es el monitor tipo planta telefónica (§60). */}
              <Route path="asistencia/equipo" element={<EmpleadoRoute><MonitorEquipo /></EmpleadoRoute>} />
              <Route path="asistencia/equipo/mes" element={<EmpleadoRoute><EquipoMensual /></EmpleadoRoute>} />
              <Route path="asistencia/equipo/horarios" element={<EmpleadoRoute><GestionHorarios vistaEquipo /></EmpleadoRoute>} />
              <Route path="asistencia/equipo/horas-extra" element={<EmpleadoRoute><HorasExtra vistaEquipo /></EmpleadoRoute>} />
              <Route path="asistencia/equipo/novedades" element={<EmpleadoRoute><NovedadesEquipo vistaEquipo /></EmpleadoRoute>} />
              <Route path="asistencia/equipo/vacaciones" element={<EmpleadoRoute><PasivoVacacional vistaEquipo /></EmpleadoRoute>} />
              {/* Retiros de Claro: solo el jefe que gestiona, en /operaciones (§61). */}
              <Route path="asistencia/equipo/retiros" element={<Navigate to="/asistencia/equipo" replace />} />
              {/* Personal del equipo: solo jefes y directores, en /operaciones (§115). */}
              <Route path="asistencia/equipo/personal" element={<Navigate to="/asistencia/equipo" replace />} />
              <Route path="asistencia/equipo/:empleadoId/trazabilidad" element={<EmpleadoRoute><TrazabilidadEmpleado /></EmpleadoRoute>} />

              {/* Rutas de asistencia — director de operaciones */}
              <Route path="operaciones" element={<DirectorOperacionesRoute><MiJornada /></DirectorOperacionesRoute>} />
              <Route path="operaciones/horario" element={<DirectorOperacionesRoute><MiHorario /></DirectorOperacionesRoute>} />
              <Route path="operaciones/trazabilidad" element={<DirectorOperacionesRoute><MiTrazabilidad /></DirectorOperacionesRoute>} />
              <Route path="operaciones/estadisticas" element={<DirectorOperacionesRoute><MisEstadisticas /></DirectorOperacionesRoute>} />
              <Route path="operaciones/equipo" element={<DirectorOperacionesRoute><EquipoAsistencia /></DirectorOperacionesRoute>} />
              <Route path="operaciones/equipo/mes" element={<DirectorOperacionesRoute><EquipoMensual /></DirectorOperacionesRoute>} />
              <Route path="operaciones/equipo/:empleadoId/trazabilidad" element={<DirectorOperacionesRoute><TrazabilidadEmpleado /></DirectorOperacionesRoute>} />
              <Route path="operaciones/horarios" element={<DirectorOperacionesRoute><GestionHorarios /></DirectorOperacionesRoute>} />
              <Route path="operaciones/horas-extra" element={<DirectorOperacionesRoute><HorasExtra /></DirectorOperacionesRoute>} />
              <Route path="operaciones/cambios-turno" element={<DirectorOperacionesRoute><CambiosTurno /></DirectorOperacionesRoute>} />
              <Route path="operaciones/reporte-horas-extra" element={<DirectorOperacionesRoute><ReporteHorasExtra /></DirectorOperacionesRoute>} />
              <Route path="operaciones/equipo/novedades" element={<DirectorOperacionesRoute><NovedadesEquipo vistaEquipo /></DirectorOperacionesRoute>} />
              <Route path="operaciones/equipo/vacaciones" element={<DirectorOperacionesRoute><PasivoVacacional vistaEquipo /></DirectorOperacionesRoute>} />
              <Route path="operaciones/equipo/retiros" element={<DirectorOperacionesRoute><RetirosEquipo vistaEquipo /></DirectorOperacionesRoute>} />
              <Route path="operaciones/equipo/personal" element={<DirectorOperacionesRoute><PersonalEquipo vistaEquipo /></DirectorOperacionesRoute>} />
              <Route path="operaciones/equipo/coordinadores" element={<DirectorOperacionesRoute><CoordinadoresEquipo vistaEquipo /></DirectorOperacionesRoute>} />
            </Route>

            {/* Ruta catch-all */}
            <Route path="*" element={<RedirectByRole />} />
          </Routes>
        </div>
      </Router>
    </AuthProvider>
  );
}

export default App;
