import React, { createContext, useContext, useState, useEffect } from 'react';
import axios from 'axios';
import AvisoSesion from '../components/AvisoSesion';
import { guardarSesion, borrarSesion, vencimientoSesion } from '../utils/sesion';

const AuthContext = createContext();

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth debe ser usado dentro de un AuthProvider');
    }
    return context;
};

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5001/api';

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    // Una sesión que ya venció (p. ej. la pestaña quedó abierta desde ayer) no se usa: se descarta al cargar.
    const [token, setToken] = useState(() => {
        const vence = vencimientoSesion();
        if (vence && vence <= Date.now()) { borrarSesion(); return null; }
        return localStorage.getItem('token');
    });
    const [loading, setLoading] = useState(true);

    // Configurar axios por defecto
    useEffect(() => {
        if (token) {
            axios.defaults.headers.common['x-auth-token'] = token;
        } else {
            delete axios.defaults.headers.common['x-auth-token'];
        }
    }, [token]);

    // Verificar token al cargar la aplicación
    useEffect(() => {
        const verifyToken = async () => {
            if (token) {
                try {
                    const response = await axios.get(`${API_BASE_URL}/auth/me`);
                    setUser(response.data);
                } catch (error) {
                    console.error('Token inválido:', error);
                    logout();
                }
            }
            setLoading(false);
        };

        verifyToken();
    }, [token]);

    const login = async (username, password) => {
        try {
            console.log('Iniciando login para:', username);
            const response = await axios.post(`${API_BASE_URL}/auth/login`, {
                username,
                password
            });

            const { token: newToken, user: userData } = response.data;

            guardarSesion(newToken);
            setToken(newToken);
            setUser(userData);
            setLoading(false);

            return { success: true, user: userData };
        } catch (error) {
            setLoading(false);
            return { 
                success: false, 
                message: error.response?.data?.msg || 'Error al iniciar sesión' 
            };
        }
    };



    const logout = () => {
        borrarSesion();
        setToken(null);
        setUser(null);
        delete axios.defaults.headers.common['x-auth-token'];
    };

    const changePassword = async (currentPassword, newPassword) => {
        try {
            const response = await axios.put(`${API_BASE_URL}/auth/change-password`, {
                currentPassword,
                newPassword
            });
            // El backend devuelve una sesión nueva (la anterior podía traer la marca de cambio
            // obligatorio). Se reemplaza para que el resto de la API vuelva a responder.
            if (response.data?.token) {
                guardarSesion(response.data.token);
                axios.defaults.headers.common['x-auth-token'] = response.data.token;
                setToken(response.data.token);
                setUser(response.data.user);
            }
            return { success: true };
        } catch (error) {
            return {
                success: false,
                message: error.response?.data?.msg || 'Error al cambiar contraseña'
            };
        }
    };

    const value = {
        user,
        token,
        loading,
        login,
        logout,
        changePassword,
        isAuthenticated: !!user,
        // Cuenta con la contraseña inicial (cédula): debe cambiarla antes de usar Gestor.
        // Viene como debeCambiarPassword del login o debe_cambiar_password de /auth/me.
        debeCambiarPassword: Boolean(user?.debeCambiarPassword || user?.debe_cambiar_password),
        isAdmin: user?.role === 'admin',
        // Vista de empleados de RRHH en solo lectura (/empleados-consulta): el admin por su rol,
        // o cualquier usuario con el permiso ver_empleados_rrhh (migración 095). Llega como
        // verEmpleadosRrhh del login o ver_empleados_rrhh de /auth/me.
        canVerEmpleadosRrhh: user?.role === 'admin' || Boolean(user?.verEmpleadosRrhh || user?.ver_empleados_rrhh),
        // Consulta de RRHH por cargo (Director de Gestión Humana, recursoshumanos §64): empleados, novedades,
        // traspasos y pasivo vacacional en solo lectura desde su portal. consultaRrhh del login o consulta_rrhh de /auth/me.
        canConsultarRrhh: Boolean(user?.consultaRrhh || user?.consulta_rrhh),
        isCoordinador: user?.role === 'coordinador',
        isJefeOperaciones: user?.role === 'jefe_operaciones',
        isAdministrativo: user?.role === 'administrativo',
        isSupervisor: user?.role === 'supervisor' || user?.role === 'coordinador', // Mantener compatibilidad
        isTechnician: user?.role === 'technician',
        isAnonimo: user?.role === 'anonimo',
        isGestorActivos: user?.role === 'gestorActivos',
        isTecnicoInventario: user?.role === 'tecnicoInventario',
        isDirectivoFinanciero: user?.role === 'directivoFinanciero',
        isDisenador: user?.role === 'disenador',
        // Financiera tiene todo lo de RRHH, como un admin del módulo (asistencia.md §32).
        isRecursosHumanos: user?.role === 'recursosHumanos' || user?.role === 'financiera',
        isFinanciera: user?.role === 'financiera',
        // SST (migración 089): recibe los candidatos de Hydra y marca los exámenes médicos.
        isSst: user?.role === 'sst',
        // Workforce (migración 114, recursoshumanos §65): consulta de RRHH y asistencia en solo lectura.
        isWorkforce: user?.role === 'workforce',
        isEmpleado: user?.role === 'empleado',
        // Gestión de equipo: el rol director_operaciones, o un empleado cuya ficha es jefe de
        // área de alguien (esJefeEquipo del login / es_jefe_equipo de /auth/me). Ver asistencia.md §23.
        isDirectorOperaciones: user?.role === 'director_operaciones'
            || (user?.role === 'empleado' && Boolean(user?.esJefeEquipo || user?.es_jefe_equipo)),
        canSupervise: user?.role === 'admin' || user?.role === 'supervisor' || user?.role === 'coordinador' || user?.role === 'administrativo' || user?.role === 'jefe_operaciones',
        canCreateIncidents: user?.role === 'admin' || user?.role === 'supervisor' || user?.role === 'coordinador' || user?.role === 'jefe_operaciones',
        // Permisos para activos
        canAccessAssets: user?.role === 'tecnicoInventario' || user?.role === 'gestorActivos' || user?.role === 'admin',
        canViewAssetHistory: user?.role === 'gestorActivos' || user?.role === 'admin'
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
            <AvisoSesion activo={Boolean(token)} />
        </AuthContext.Provider>
    );
};