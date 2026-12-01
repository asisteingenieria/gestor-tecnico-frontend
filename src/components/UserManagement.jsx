import React, { useState, useEffect } from 'react';
import { userService, userCompanyService } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { 
    Plus, 
    Search, 
    Users, 
    Edit, 
    Trash2, 
    Eye, 
    EyeOff, 
    Save,
    X,
    UserPlus,
    Shield,
    Settings,
    MapPin,
    KeyRound,
    Contact
} from 'lucide-react';
import RestablecerPasswordModal from './usuarios/RestablecerPasswordModal';
import CuentasPorCedula from './usuarios/CuentasPorCedula';

const UserManagement = () => {
    const { user } = useAuth();
    // La lista usa `user` como variable de cada fila: este es el admin con la sesión abierta.
    const currentUser = user;
    const isIronManTheme = user?.username === 'davidlopez10';
    const [users, setUsers] = useState([]);
    const [filteredUsers, setFilteredUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [roleFilter, setRoleFilter] = useState('all');
    const [sedeFilter, setSedeFilter] = useState('all');
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);
    const [selectedUser, setSelectedUser] = useState(null);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    // Pestaña: usuarios del sistema (`users`) o cuentas por cédula (`cuenta_empleado`).
    const [pestana, setPestana] = useState('usuarios');
    // Cuenta a la que se le restablece la contraseña (modal).
    const [cuentaRestablecer, setCuentaRestablecer] = useState(null);

    // Form data para crear/editar usuario
    const [formData, setFormData] = useState({
        username: '',
        password: '',
        full_name: '',
        role: '',
        sede: 'bogota',
        departamento: 'claro',
        users_company_id: null,
        ver_empleados_rrhh: false
    });
    const [showPassword, setShowPassword] = useState(false);
    const [empleadosDisponibles, setEmpleadosDisponibles] = useState([]);
    const [loadingEmpleados, setLoadingEmpleados] = useState(false);
    // Texto del buscador de la ficha de RRHH (nombre o cédula).
    const [busquedaEmpleado, setBusquedaEmpleado] = useState('');

    // Roles que necesitan estar vinculados a una ficha de RRHH (users_company): para
    // director_operaciones/empleado, porque el módulo de asistencia lo exige — ver
    // users_company_id en CLAUDE.md/asistencia.md. Para recursosHumanos, porque al
    // registrar un empleado nuevo ese mismo id se guarda como "analista encargado" del alta.
    const ROLES_VINCULADOS_A_EMPLEADO = ['director_operaciones', 'empleado', 'recursosHumanos', 'financiera', 'sst'];

    const roles = [
        // Administrador (admin) es distinto de "Administrativo": es el rol con el menú completo.
        // Se incluye para poder editar una cuenta admin sin cambiarle el rol sin querer.
        { value: 'admin', label: 'Administrador', color: 'bg-red-100 text-red-800' },
        { value: 'coordinador', label: 'Coordinador', color: 'bg-blue-100 text-blue-800' },
        { value: 'technician', label: 'Técnico', color: 'bg-green-100 text-green-800' },
        { value: 'jefe_operaciones', label: 'Jefe de Operaciones', color: 'bg-purple-100 text-purple-800' },
        { value: 'administrativo', label: 'Administrativo', color: 'bg-orange-100 text-orange-800' },
        { value: 'gestorActivos', label: 'Gestor de Activos', color: 'bg-indigo-100 text-indigo-800' },
        { value: 'tecnicoInventario', label: 'Técnico Inventario', color: 'bg-teal-100 text-teal-800' },
        { value: 'disenador', label: 'Diseñador', color: 'bg-purple-100 text-purple-800' },
        { value: 'recursosHumanos', label: 'Recursos Humanos', color: 'bg-pink-100 text-pink-800' },
        { value: 'financiera', label: 'Financiera', color: 'bg-emerald-100 text-emerald-800' },
        { value: 'sst', label: 'SST', color: 'bg-rose-100 text-rose-800' },
        { value: 'workforce', label: 'Workforce', color: 'bg-cyan-100 text-cyan-800' },
        // Ya no se crean (asistencia.md §26): los jefes gestionan su equipo con su cuenta por
        // cédula. Se deja para mostrar y editar las cuentas que ya existen.
        { value: 'director_operaciones', label: 'Director de Operaciones', color: 'bg-cyan-100 text-cyan-800', obsoleto: true },
        { value: 'empleado', label: 'Empleado', color: 'bg-yellow-100 text-yellow-800' }
    ];

    const sedes = [
        { value: 'bogota', label: 'Bogotá' },
        { value: 'barranquilla', label: 'Barranquilla' }
    ];

    const getDepartamentosBySede = (sede) => {
        if (sede === 'bogota') {
            return [
                { value: 'claro', label: 'Claro' },
                { value: 'obama', label: 'Obama' },
                { value: 'vital', label: 'Vital' },
                { value: 'tecnologia', label: 'Tecnología' },
                { value: 'reclutamiento', label: 'Reclutamiento' },
                { value: 'rrhh', label: 'Recursos Humanos' },
                { value: 'formacion_claro', label: 'Sala Formación Claro' },
                { value: 'formacion_obama', label: 'Sala Formación Obama' },
                { value: 'recepcion', label: 'Recepción' },
                { value: 'area_financiera', label: 'Área Financiera' }
            ];
        }
        // Barranquilla solo tiene claro/obama (remoto por AnyDesk)
        return [
            { value: 'obama', label: 'Obama' },
            { value: 'claro', label: 'Claro' }
        ];
    };

    const departamentos = getDepartamentosBySede(formData.sede);

    // Trae las fichas de RRHH (users_company) sin cuenta de login vinculada, para el
    // selector de director_operaciones/empleado. `currentUsersCompanyId` (al editar) se
    // agrega aparte porque el filtro sin_usuario la excluye (ya está vinculada a sí misma).
    const cargarEmpleadosDisponibles = async (currentUsersCompanyId = null) => {
        try {
            setLoadingEmpleados(true);
            const response = await userCompanyService.getAll({ sin_usuario: true });
            let empleados = response.data.empleados || [];

            if (currentUsersCompanyId && !empleados.some(e => e.id === currentUsersCompanyId)) {
                try {
                    const actual = await userCompanyService.getById(currentUsersCompanyId);
                    if (actual.data?.empleado) {
                        empleados = [actual.data.empleado, ...empleados];
                    }
                } catch (err) {
                    console.error('Error cargando el empleado vinculado actual:', err);
                }
            }

            setEmpleadosDisponibles(empleados);
            setBusquedaEmpleado('');
        } catch (error) {
            console.error('Error cargando empleados disponibles:', error);
            setEmpleadosDisponibles([]);
        } finally {
            setLoadingEmpleados(false);
        }
    };

    const handleRoleChange = (newRole) => {
        setFormData(prev => ({
            ...prev,
            role: newRole,
            users_company_id: ROLES_VINCULADOS_A_EMPLEADO.includes(newRole) ? prev.users_company_id : null
        }));

        if (ROLES_VINCULADOS_A_EMPLEADO.includes(newRole)) {
            // Si el usuario editado ya tenía una ficha vinculada (por ejemplo, venía de
            // director_operaciones y pasa a empleado), se incluye en la lista aunque el
            // filtro sin_usuario la excluya por estar vinculada a este mismo usuario.
            cargarEmpleadosDisponibles(showEditModal ? (selectedUser?.users_company_id || null) : null);
        }
    };

    const handleEmpleadoSeleccionado = (empleadoIdRaw) => {
        const empleadoId = empleadoIdRaw ? parseInt(empleadoIdRaw, 10) : null;
        const empleado = empleadosDisponibles.find(e => e.id === empleadoId);
        setFormData(prev => ({
            ...prev,
            users_company_id: empleadoId,
            full_name: empleado ? empleado.nombre_completo : prev.full_name
        }));
    };

    // Fichas que coinciden con el buscador por nombre o cédula (sin tildes ni mayúsculas; la cédula
    // sin puntos ni espacios). La ficha ya elegida se mantiene aunque no coincida, para no
    // dejar un valor seleccionado fuera de la lista.
    const sinTildes = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const empleadosFiltrados = (() => {
        const texto = sinTildes(busquedaEmpleado).trim();
        if (!texto) return empleadosDisponibles;
        const digitos = texto.replace(/[^0-9]/g, '');
        return empleadosDisponibles.filter(emp =>
            emp.id === formData.users_company_id
            || sinTildes(emp.nombre_completo).includes(texto)
            || (digitos && String(emp.numero_identificacion || '').replace(/[^0-9]/g, '').includes(digitos))
        );
    })();

    const handleSedeChange = (newSede) => {
        const newDepartamentos = getDepartamentosBySede(newSede);
        const currentDept = formData.departamento;
        
        // Si el departamento actual no existe en la nueva sede, resetear a Obama
        const deptExists = newDepartamentos.some(d => d.value === currentDept);
        
        setFormData({
            ...formData,
            sede: newSede,
            departamento: deptExists ? currentDept : 'obama'
        });
    };

    useEffect(() => {
        loadUsers();
    }, []);

    useEffect(() => {
        filterUsers();
    }, [users, searchTerm, roleFilter, sedeFilter]);

    const loadUsers = async () => {
        try {
            setLoading(true);
            const response = await userService.getAll();
            setUsers(response.data);
        } catch (error) {
            console.error('Error cargando usuarios:', error);
            setError('Error al cargar los usuarios');
        } finally {
            setLoading(false);
        }
    };

    const filterUsers = () => {
        let filtered = users;

        // Filtro por búsqueda
        if (searchTerm) {
            filtered = filtered.filter(user => 
                user.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                user.username.toLowerCase().includes(searchTerm.toLowerCase())
            );
        }

        // Filtro por rol
        if (roleFilter !== 'all') {
            filtered = filtered.filter(user => user.role === roleFilter);
        }

        // Filtro por sede
        if (sedeFilter !== 'all') {
            filtered = filtered.filter(user => user.sede === sedeFilter);
        }

        setFilteredUsers(filtered);
    };

    const getRoleInfo = (role) => {
        const roleInfo = roles.find(r => r.value === role);
        if (roleInfo) return roleInfo;
        
        // Fallback para roles no definidos
        if (role === 'admin') return { label: 'Administrador', color: 'bg-red-100 text-red-800' };
        if (role === 'supervisor') return { label: 'Coordinador', color: 'bg-blue-100 text-blue-800' };
        if (role === 'jefe_operaciones') return { label: 'Jefe de Operaciones', color: 'bg-purple-100 text-purple-800' };
        return { label: role, color: 'bg-gray-100 text-gray-800' };
    };

    const handleCreateUser = () => {
        setFormData({
            username: '',
            password: '',
            full_name: '',
            role: '',
            sede: 'bogota',
            departamento: 'claro',
            users_company_id: null,
            ver_empleados_rrhh: false
        });
        setEmpleadosDisponibles([]);
        setBusquedaEmpleado('');
        setShowCreateModal(true);
        setError('');
        setSuccess('');
    };

    const handleEditUser = (user) => {
        setSelectedUser(user);
        setFormData({
            username: user.username,
            password: '', // No mostrar la contraseña actual
            full_name: user.full_name,
            role: user.role,
            sede: user.sede || 'bogota',
            departamento: user.departamento || 'claro',
            users_company_id: user.users_company_id || null,
            ver_empleados_rrhh: Boolean(user.ver_empleados_rrhh)
        });
        if (ROLES_VINCULADOS_A_EMPLEADO.includes(user.role)) {
            cargarEmpleadosDisponibles(user.users_company_id || null);
        } else {
            setEmpleadosDisponibles([]);
        }
        setShowEditModal(true);
        setError('');
        setSuccess('');
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        
        if (!formData.username || !formData.full_name || !formData.role) {
            setError('Todos los campos son requeridos');
            return;
        }

        if (showCreateModal && !formData.password) {
            setError('La contraseña es requerida');
            return;
        }

        if (formData.password && formData.password.length < 6) {
            setError('La contraseña debe tener al menos 6 caracteres');
            return;
        }

        if (ROLES_VINCULADOS_A_EMPLEADO.includes(formData.role) && !formData.users_company_id) {
            setError('Selecciona el empleado (ficha de RRHH) que corresponde a esta cuenta');
            return;
        }

        try {
            setLoading(true);

            // Preparar datos para envío
            const submitData = { ...formData };

            // Para técnicos, administrativos, directores de operaciones y empleados, no asignar departamento específico
            if (submitData.role === 'technician' || submitData.role === 'administrativo' || submitData.role === 'director_operaciones' || submitData.role === 'empleado') {
                submitData.departamento = null;
            }

            // Para gestores de activos y técnicos de inventario, no asignar sede ni departamento
            if (submitData.role === 'gestorActivos' || submitData.role === 'tecnicoInventario' || submitData.role === 'disenador' || submitData.role === 'recursosHumanos' || submitData.role === 'financiera' || submitData.role === 'sst' || submitData.role === 'workforce') {
                submitData.sede = null;
                submitData.departamento = null;
            }

            // users_company_id solo aplica a director_operaciones/empleado
            if (!ROLES_VINCULADOS_A_EMPLEADO.includes(submitData.role)) {
                submitData.users_company_id = null;
            }

            if (showCreateModal) {
                await userService.create(submitData);
                setSuccess('Usuario creado exitosamente');
            } else {
                const updateData = { ...submitData };
                if (!updateData.password) {
                    delete updateData.password; // No actualizar contraseña si está vacía
                }
                await userService.update(selectedUser.id, updateData);
                setSuccess('Usuario actualizado exitosamente');
            }

            setShowCreateModal(false);
            setShowEditModal(false);
            loadUsers();
            
        } catch (error) {
            console.error('Error guardando usuario:', error);
            setError(error.response?.data?.msg || 'Error al guardar el usuario');
        } finally {
            setLoading(false);
        }
    };

    const handleDeleteUser = async (userId, username) => {
        const confirmDelete = window.confirm(
            `¿Estás seguro de que quieres eliminar al usuario "${username}"?\n\n` +
            `Esta acción no se puede deshacer.`
        );
        
        if (!confirmDelete) return;

        try {
            setLoading(true);
            await userService.delete(userId);
            setSuccess('Usuario eliminado exitosamente');
            loadUsers();
        } catch (error) {
            console.error('Error eliminando usuario:', error);
            setError(error.response?.data?.msg || 'Error al eliminar el usuario');
        } finally {
            setLoading(false);
        }
    };

    const closeModal = () => {
        setShowCreateModal(false);
        setShowEditModal(false);
        setSelectedUser(null);
        setError('');
        setSuccess('');
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center h-64">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between space-y-4 sm:space-y-0">
                <div className="flex-1">
                    <h1 className={`text-xl sm:text-2xl font-bold ${isIronManTheme ? 'text-[#E5E7EB] ironman-glow' : 'text-gray-900'}`}>Gestión de Usuarios</h1>
                    <p className={`text-sm sm:text-base mt-1 ${isIronManTheme ? 'text-[#94A3B8]' : 'text-gray-600'}`}>
                        Administrar coordinadores y técnicos del sistema
                    </p>
                </div>
                <button
                    onClick={handleCreateUser}
                    className="inline-flex items-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                >
                    <UserPlus className="h-4 w-4 mr-2" />
                    Crear Usuario
                </button>
            </div>

            {/* Pestañas */}
            <div className="flex gap-2 border-b border-gray-200">
                {[
                    { id: 'usuarios', label: 'Usuarios del sistema', icon: Users },
                    { id: 'cedula', label: 'Cuentas por cédula', icon: Contact }
                ].map(({ id, label, icon: IconoPestana }) => (
                    <button
                        key={id}
                        onClick={() => setPestana(id)}
                        className={`inline-flex items-center px-4 py-2 -mb-px border-b-2 text-sm font-medium ${pestana === id ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                    >
                        <IconoPestana className="h-4 w-4 mr-2" />
                        {label}
                    </button>
                ))}
            </div>

            {pestana === 'cedula' ? (
                <CuentasPorCedula />
            ) : (<>
            {/* Alertas */}
            {error && (
                <div className="bg-red-50 border border-red-200 rounded-md p-3">
                    <p className="text-sm text-red-700">{error}</p>
                </div>
            )}

            {success && (
                <div className="bg-green-50 border border-green-200 rounded-md p-3">
                    <p className="text-sm text-green-700">{success}</p>
                </div>
            )}

            {/* Filtros */}
            <div className="bg-white shadow rounded-lg p-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    {/* Búsqueda */}
                    <div className="md:col-span-2">
                        <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                <Search className="h-5 w-5 text-gray-400" />
                            </div>
                            <input
                                type="text"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                placeholder="Buscar por nombre o usuario..."
                                className="block w-full pl-10 pr-3 py-2 border border-gray-300 rounded-md leading-5 bg-white placeholder-gray-500 focus:outline-none focus:placeholder-gray-400 focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                            />
                        </div>
                    </div>

                    {/* Filtro por rol */}
                    <div>
                        <select
                            value={roleFilter}
                            onChange={(e) => setRoleFilter(e.target.value)}
                            className="block w-full px-3 py-2 border border-gray-300 rounded-md bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                        >
                            <option value="all">Todos los roles</option>
                            <option value="admin">Administradores</option>
                            <option value="coordinador">Coordinadores</option>
                            <option value="technician">Técnicos</option>
                            <option value="jefe_operaciones">Jefes de Operaciones</option>
                            <option value="gestorActivos">Gestores de Activos</option>
                            <option value="tecnicoInventario">Técnicos Inventario</option>
                            <option value="disenador">Diseñadores</option>
                            <option value="recursosHumanos">Recursos Humanos</option>
                            <option value="financiera">Financiera</option>
                            <option value="sst">SST</option>
                            <option value="workforce">Workforce</option>
                            <option value="director_operaciones">Directores de Operaciones</option>
                            <option value="empleado">Empleados</option>
                        </select>
                    </div>

                    {/* Filtro por sede */}
                    <div>
                        <select
                            value={sedeFilter}
                            onChange={(e) => setSedeFilter(e.target.value)}
                            className="block w-full px-3 py-2 border border-gray-300 rounded-md bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                        >
                            <option value="all">Todas las sedes</option>
                            {sedes.map(sede => (
                                <option key={sede.value} value={sede.value}>{sede.label}</option>
                            ))}
                        </select>
                    </div>
                </div>
            </div>

            {/* Lista de usuarios */}
            <div className="bg-white shadow overflow-hidden sm:rounded-lg">
                <div className="px-4 py-5 sm:p-6">
                    <div className="flex items-center mb-4">
                        <Users className="h-5 w-5 text-gray-400 mr-2" />
                        <span className="text-sm text-gray-600">
                            Mostrando {filteredUsers.length} de {users.length} usuarios
                        </span>
                    </div>
                    
                    {filteredUsers.length === 0 ? (
                        <div className="text-center py-12">
                            <Users className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                            <h3 className="text-lg font-medium text-gray-900 mb-2">
                                {users.length === 0 ? 'No hay usuarios' : 'No se encontraron usuarios'}
                            </h3>
                            <p className="text-gray-500">
                                {users.length === 0 
                                    ? 'Crea el primer usuario del sistema'
                                    : 'Intenta ajustar los filtros de búsqueda'
                                }
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {filteredUsers.map((user) => (
                                <div key={user.id} className="border border-gray-200 rounded-lg p-4">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between space-y-3 sm:space-y-0">
                                        <div className="flex-1">
                                            <div className="flex flex-col sm:flex-row sm:items-center space-y-2 sm:space-y-0 sm:space-x-4 mb-2">
                                                <div className="flex items-center">
                                                    <Shield className="h-4 w-4 mr-2 text-gray-400" />
                                                    <span className="font-medium text-gray-900">
                                                        {user.full_name}
                                                    </span>
                                                    <span className="ml-2 text-sm text-gray-500">
                                                        @{user.username}
                                                    </span>
                                                </div>
                                                <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${getRoleInfo(user.role).color}`}>
                                                    {getRoleInfo(user.role).label}
                                                </span>
                                                {user.debe_cambiar_password ? (
                                                    <span className="inline-flex px-2 py-1 text-xs font-semibold rounded-full bg-amber-100 text-amber-800">
                                                        Debe cambiar contraseña
                                                    </span>
                                                ) : null}
                                            </div>
                                            
                                            <div className="flex flex-col sm:flex-row sm:items-center space-y-1 sm:space-y-0 sm:space-x-4 text-sm text-gray-500">
                                                <div className="flex items-center">
                                                    <MapPin className="h-4 w-4 mr-1" />
                                                    <span>
                                                        {(user.role === 'gestorActivos' || user.role === 'tecnicoInventario' || user.role === 'disenador' || user.role === 'recursosHumanos' || user.role === 'financiera' || user.role === 'sst' || user.role === 'workforce')
                                                            ? (user.role === 'gestorActivos' ? 'Gestión de Activos - Sin sede específica' : user.role === 'disenador' ? 'Diseñador - Sin sede específica' : user.role === 'recursosHumanos' ? 'Recursos Humanos - Sin sede específica' : user.role === 'financiera' ? 'Financiera - Sin sede específica' : user.role === 'sst' ? 'SST - Sin sede específica' : user.role === 'workforce' ? 'Workforce - Sin sede específica' : 'Técnico Inventario - Sin sede específica')
                                                            : `${sedes.find(s => s.value === user.sede)?.label || user.sede}${user.departamento ? ` - ${departamentos.find(d => d.value === user.departamento)?.label || user.departamento}` : ''}`
                                                        }
                                                    </span>
                                                </div>
                                                <span>
                                                    Creado: {new Date(user.created_at).toLocaleDateString()}
                                                </span>
                                            </div>
                                        </div>
                                        
                                        <div className="flex space-x-2">
                                            <button
                                                onClick={() => handleEditUser(user)}
                                                className="inline-flex items-center px-3 py-1 border border-gray-300 text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                                            >
                                                <Edit className="h-4 w-4 mr-1" />
                                                Editar
                                            </button>
                                            {user.id !== currentUser?.id && (
                                                <button
                                                    onClick={() => setCuentaRestablecer({ tipo: 'usuario', id: user.id, nombre: user.full_name, usuario: user.username, cedula: user.cedula })}
                                                    title="Restablecer contraseña"
                                                    className="inline-flex items-center px-3 py-1 border border-amber-300 text-sm font-medium rounded-md text-amber-700 bg-white hover:bg-amber-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-amber-500"
                                                >
                                                    <KeyRound className="h-4 w-4 mr-1" />
                                                    Contraseña
                                                </button>
                                            )}
                                            {user.role !== 'admin' && (
                                                <button
                                                    onClick={() => handleDeleteUser(user.id, user.username)}
                                                    className="inline-flex items-center px-3 py-1 border border-red-300 text-sm font-medium rounded-md text-red-700 bg-white hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500"
                                                >
                                                    <Trash2 className="h-4 w-4 mr-1" />
                                                    Eliminar
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
            </>)}

            {cuentaRestablecer && (
                <RestablecerPasswordModal
                    cuenta={cuentaRestablecer}
                    // Recarga al cerrar, no al restablecer: loadUsers pone el spinner de pantalla
                    // completa y desmontaría el modal antes de mostrar la contraseña.
                    onClose={(restablecida) => { setCuentaRestablecer(null); if (restablecida) loadUsers(); }}
                />
            )}

            {/* Modal para crear/editar usuario */}
            {(showCreateModal || showEditModal) && (
                <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
                    <div className="relative top-10 mx-auto p-5 border max-w-md shadow-lg rounded-md bg-white">
                        <div className="mt-3">
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-lg font-medium text-gray-900">
                                    {showCreateModal ? 'Crear Usuario' : 'Editar Usuario'}
                                </h3>
                                <button
                                    onClick={closeModal}
                                    className="text-gray-400 hover:text-gray-600"
                                >
                                    <X className="h-6 w-6" />
                                </button>
                            </div>
                            
                            <form onSubmit={handleSubmit} className="space-y-4">
                                {/* Nombre completo */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                        Nombre Completo *
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        value={formData.full_name}
                                        onChange={(e) => setFormData({...formData, full_name: e.target.value})}
                                        className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                        placeholder="Ej: Juan Pérez"
                                    />
                                </div>

                                {/* Usuario */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                        Nombre de Usuario *
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        value={formData.username}
                                        onChange={(e) => setFormData({...formData, username: e.target.value})}
                                        className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                        placeholder="Ej: jperez"
                                    />
                                </div>

                                {/* Contraseña */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                        Contraseña {showCreateModal ? '*' : '(dejar vacío para no cambiar)'}
                                    </label>
                                    <div className="relative">
                                        <input
                                            type={showPassword ? "text" : "password"}
                                            required={showCreateModal}
                                            value={formData.password}
                                            onChange={(e) => setFormData({...formData, password: e.target.value})}
                                            className="w-full border border-gray-300 rounded-md px-3 py-2 pr-10 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                            placeholder="Mínimo 6 caracteres"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword(!showPassword)}
                                            className="absolute inset-y-0 right-0 pr-3 flex items-center"
                                        >
                                            {showPassword ? (
                                                <EyeOff className="h-4 w-4 text-gray-400" />
                                            ) : (
                                                <Eye className="h-4 w-4 text-gray-400" />
                                            )}
                                        </button>
                                    </div>
                                </div>

                                {/* Rol */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                        Rol *
                                    </label>
                                    <select
                                        required
                                        value={formData.role}
                                        onChange={(e) => handleRoleChange(e.target.value)}
                                        className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                    >
                                        <option value="">Seleccionar rol...</option>
                                        {roles.filter(role => !role.obsoleto || role.value === formData.role).map(role => (
                                            <option key={role.value} value={role.value}>
                                                {role.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                {/* Permiso: ver empleados de RRHH en solo lectura (migración 095).
                                    Para roles que no administran RRHH por sí mismos (admin, RRHH y
                                    financiera ya lo ven). Útil para habilitarle la vista a un
                                    técnico puntual sin cambiarle el rol. */}
                                {formData.role && !['admin', 'recursosHumanos', 'financiera'].includes(formData.role) && (
                                    <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
                                        <label className="flex items-start gap-2 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={Boolean(formData.ver_empleados_rrhh)}
                                                onChange={(e) => setFormData({ ...formData, ver_empleados_rrhh: e.target.checked })}
                                                className="mt-1 h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                                            />
                                            <span className="text-sm text-gray-700">
                                                <strong>Ver empleados de RRHH (solo lectura)</strong>
                                                <span className="block text-xs text-gray-500 mt-0.5">
                                                    Agrega al menú la opción "Empleados RRHH": puede ver la lista, la
                                                    ficha completa y los documentos de los empleados, pero no crear,
                                                    editar, eliminar, importar ni retirar.
                                                </span>
                                            </span>
                                        </label>
                                    </div>
                                )}

                                {/* Empleado (ficha RRHH) - director_operaciones, empleado y recursosHumanos */}
                                {ROLES_VINCULADOS_A_EMPLEADO.includes(formData.role) && (
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">
                                            Empleado (ficha de RRHH) *
                                        </label>
                                        <input
                                            type="search"
                                            value={busquedaEmpleado}
                                            onChange={(e) => setBusquedaEmpleado(e.target.value)}
                                            disabled={loadingEmpleados}
                                            placeholder="Buscar por nombre o cédula…"
                                            aria-label="Buscar empleado por nombre o cédula"
                                            className="w-full border border-gray-300 rounded-md px-3 py-2 mb-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                        />
                                        <select
                                            required
                                            value={formData.users_company_id || ''}
                                            onChange={(e) => handleEmpleadoSeleccionado(e.target.value)}
                                            disabled={loadingEmpleados}
                                            className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                        >
                                            <option value="">
                                                {loadingEmpleados ? 'Cargando empleados...' : 'Seleccionar empleado...'}
                                            </option>
                                            {empleadosFiltrados.map(emp => (
                                                <option key={emp.id} value={emp.id}>
                                                    {emp.nombre_completo}
                                                    {emp.numero_identificacion ? ` — ${emp.numero_identificacion}` : ''}
                                                    {emp.cargo_nombre ? ` · ${emp.cargo_nombre}` : ''}
                                                </option>
                                            ))}
                                        </select>
                                        {!loadingEmpleados && empleadosDisponibles.length === 0 && (
                                            <p className="mt-1 text-xs text-red-600">
                                                No hay fichas de RRHH sin vincular. Créalas primero en Recursos Humanos.
                                            </p>
                                        )}
                                        {busquedaEmpleado.trim() && !loadingEmpleados && (
                                            <p className={`mt-1 text-xs ${empleadosFiltrados.length === 0 ? 'text-red-600' : 'text-gray-500'}`}>
                                                {empleadosFiltrados.length === 0
                                                    ? 'Ningún empleado sin cuenta coincide con la búsqueda.'
                                                    : `${empleadosFiltrados.length} de ${empleadosDisponibles.length} empleados coinciden.`}
                                            </p>
                                        )}
                                        <p className="mt-1 text-xs text-gray-500">
                                            El nombre completo se toma de la ficha seleccionada.
                                        </p>
                                    </div>
                                )}

                                {/* Sede - Solo mostrar si NO es gestorActivos */}
                                {formData.role !== 'gestorActivos' && formData.role !== 'tecnicoInventario' && formData.role !== 'disenador' && formData.role !== 'recursosHumanos' && formData.role !== 'financiera' && formData.role !== 'sst' && formData.role !== 'workforce' && (
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">
                                            Sede *
                                        </label>
                                        <select
                                            required
                                            value={formData.sede}
                                            onChange={(e) => handleSedeChange(e.target.value)}
                                            className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                        >
                                            {sedes.map(sede => (
                                                <option key={sede.value} value={sede.value}>
                                                    {sede.label}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                {/* Departamento - Solo mostrar para coordinadores y jefes de operaciones */}
                                {(formData.role === 'coordinador' || formData.role === 'jefe_operaciones') && (
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">
                                            Departamento *
                                        </label>
                                        <select
                                            required
                                            value={formData.departamento}
                                            onChange={(e) => setFormData({...formData, departamento: e.target.value})}
                                            className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                        >
                                            {departamentos.map(dept => (
                                                <option key={dept.value} value={dept.value}>
                                                    {dept.label}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                                
                                {/* Mensaje informativo para técnicos */}
                                {formData.role === 'technician' && (
                                    <div className="bg-blue-50 border border-blue-200 rounded-md p-3">
                                        <p className="text-sm text-blue-700">
                                            <strong>Nota:</strong> Los técnicos no tienen departamento asignado específico. 
                                            Pueden trabajar en cualquier departamento según las necesidades.
                                        </p>
                                    </div>
                                )}

                                {/* Mensaje informativo para gestores de activos */}
                                {formData.role === 'gestorActivos' && (
                                    <div className="bg-indigo-50 border border-indigo-200 rounded-md p-3">
                                        <p className="text-sm text-indigo-700">
                                            <strong>Nota:</strong> Los gestores de activos tienen acceso exclusivo al módulo de gestión de activos. 
                                            No requieren sede ni departamento específico.
                                        </p>
                                    </div>
                                )}

                                {/* Mensaje informativo para diseñadores */}
                                {formData.role === 'disenador' && (
                                    <div className="bg-purple-50 border border-purple-200 rounded-md p-3">
                                        <p className="text-sm text-purple-700">
                                            Los diseñadores gestionan solicitudes de diseño. No requieren sede ni departamento específico.
                                        </p>
                                    </div>
                                )}

                                {/* Mensaje informativo para recursos humanos */}
                                {formData.role === 'recursosHumanos' && (
                                    <div className="bg-pink-50 border border-pink-200 rounded-md p-3">
                                        <p className="text-sm text-pink-700">
                                            <strong>Nota:</strong> Recursos Humanos tiene acceso exclusivo al módulo de gestión de empleados.
                                            No requiere sede ni departamento específico.
                                        </p>
                                    </div>
                                )}

                                {/* Mensaje informativo para SST (migración 089) */}
                                {formData.role === 'sst' && (
                                    <div className="bg-rose-50 border border-rose-200 rounded-md p-3">
                                        <p className="text-sm text-rose-700">
                                            <strong>Nota:</strong> SST recibe los candidatos que envía Hydra a contratación y marca si asistieron
                                            a los exámenes médicos y si los aprobaron. RRHH solo registra a los aprobados. No requiere sede ni departamento.
                                        </p>
                                    </div>
                                )}

                                {/* Mensaje informativo para Workforce (migración 114) */}
                                {formData.role === 'workforce' && (
                                    <div className="bg-cyan-50 border border-cyan-200 rounded-md p-3">
                                        <p className="text-sm text-cyan-700">
                                            <strong>Nota:</strong> Workforce consulta en solo lectura, con descarga en Excel: personal (solo información
                                            laboral, sin datos personales, salario ni documentos), novedades, traspasos, pasivo vacacional en días,
                                            horas extra en horas y novedades de asistencia. No requiere sede ni departamento.
                                        </p>
                                    </div>
                                )}

                                {/* Mensaje informativo para financiera */}
                                {formData.role === 'financiera' && (
                                    <div className="bg-emerald-50 border border-emerald-200 rounded-md p-3">
                                        <p className="text-sm text-emerald-700">
                                            <strong>Nota:</strong> Financiera tiene todo el módulo de Recursos Humanos, recibe los reportes de horas extras
                                            de los jefes de área y ve la trazabilidad de asistencia de todos los empleados. No requiere sede ni departamento.
                                        </p>
                                    </div>
                                )}

                                {/* Mensaje informativo para técnicos de inventario */}
                                {formData.role === 'tecnicoInventario' && (
                                    <div className="bg-teal-50 border border-teal-200 rounded-md p-3">
                                        <p className="text-sm text-teal-700">
                                            <strong>Nota:</strong> Los técnicos de inventario tienen acceso al módulo de inventario.
                                            No requieren sede ni departamento específico.
                                        </p>
                                    </div>
                                )}

                                {/* Mensaje informativo para directores de operaciones */}
                                {formData.role === 'director_operaciones' && (
                                    <div className="bg-cyan-50 border border-cyan-200 rounded-md p-3">
                                        <p className="text-sm text-cyan-700">
                                            <strong>Nota:</strong> El director de operaciones gestiona horarios, horas extra y la trazabilidad de asistencia de su equipo. No requiere departamento específico.
                                        </p>
                                    </div>
                                )}

                                {/* Mensaje informativo para empleados */}
                                {formData.role === 'empleado' && (
                                    <div className="bg-yellow-50 border border-yellow-200 rounded-md p-3">
                                        <p className="text-sm text-yellow-700">
                                            <strong>Nota:</strong> El empleado registra su asistencia (entrada, pausas, salida) en el módulo de asistencia. No requiere departamento específico.
                                        </p>
                                    </div>
                                )}

                                {/* Mensaje informativo para administrativos */}
                                {formData.role === 'administrativo' && (
                                    <div className="bg-orange-50 border border-orange-200 rounded-md p-3">
                                        <p className="text-sm text-orange-700">
                                            <strong>Nota:</strong> Los administrativos manejan tareas generales de su sede y no tienen departamento específico asignado.
                                        </p>
                                    </div>
                                )}

                                {/* Mensaje informativo para jefes de operaciones */}
                                {formData.role === 'jefe_operaciones' && (
                                    <div className="bg-purple-50 border border-purple-200 rounded-md p-3">
                                        <p className="text-sm text-purple-700">
                                            <strong>Nota:</strong> Los jefes de operaciones supervisan incidencias de su departamento específico en su sede.
                                        </p>
                                    </div>
                                )}

                                {/* Botones */}
                                <div className="flex justify-end space-x-3 pt-4">
                                    <button
                                        type="button"
                                        onClick={closeModal}
                                        className="px-4 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 hover:bg-gray-50"
                                    >
                                        Cancelar
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={loading}
                                        className="flex items-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50"
                                    >
                                        <Save className="h-4 w-4 mr-2" />
                                        {loading ? 'Guardando...' : (showCreateModal ? 'Crear' : 'Actualizar')}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default UserManagement;