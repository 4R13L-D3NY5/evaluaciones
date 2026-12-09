package com.xpertiflow.evaluaciones.application;

import com.xpertiflow.evaluaciones.api.dto.ConfiguracionEvaluacionesDto;
import com.xpertiflow.evaluaciones.api.dto.ConfiguracionParcialDto;
import com.xpertiflow.evaluaciones.domain.entity.ConfiguracionEvaluaciones;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.xpertiflow.evaluaciones.domain.entity.AuditoriaUsuario;
import com.xpertiflow.evaluaciones.domain.repository.AuditoriaUsuarioRepository;
import com.xpertiflow.evaluaciones.domain.repository.ConfiguracionEvaluacionesRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class ConfiguracionEvaluacionesService {

    private static final short CONFIGURACION_ID = 1;
    private static final int RATIO_POR_DEFECTO = 5;
    private static final int DURACION_VIRTUAL_POR_DEFECTO = 45;
    private static final int CUENTA_REGRESIVA_VIRTUAL_POR_DEFECTO = 15;
    private static final String FORMATO_HOJA_POR_DEFECTO = "Oficio (Folio UNITEPC)";
    private static final String TIPO_LETRA_POR_DEFECTO = "Times New Roman";
    private static final int TAMANO_LETRA_POR_DEFECTO = 11;
    private static final String ESPACIADO_LEADING_POR_DEFECTO = "0.8em (línea) · 1.2em (pregunta)";
    private static final int MINUTOS_ENTREGA_POR_DEFECTO = 15;
    private static final int HORAS_GENERACION_POR_DEFECTO = 144;
    private static final int HORAS_PATRON_POR_DEFECTO = 8;
    private static final int HORAS_LISTA_POR_DEFECTO = 24;
    private static final int HORAS_CANDADO_POR_DEFECTO = 72;
    private static final int MINUTOS_MINIMOS_DEVOLUCION_POR_DEFECTO = 45;
    private static final String EXAMEN_EN_CURSO_POR_DEFECTO = "1ER_PARCIAL";

    private final ConfiguracionEvaluacionesRepository repository;
    private final ObjectMapper objectMapper;
    private final AuditoriaUsuarioRepository auditoriaUsuarioRepository;
    private final com.xpertiflow.evaluaciones.domain.repository.UsuarioSistemaRepository usuarioRepository;

    @Transactional(readOnly = true)
    public ConfiguracionEvaluacionesDto obtener() {
        return mapear(repository.findById(CONFIGURACION_ID).orElseGet(this::configuracionDefecto));
    }

    public ConfiguracionEvaluacionesDto guardar(ConfiguracionEvaluacionesDto request) {
        return guardar(request, request.getActualizadoPor(), "127.0.0.1");
    }

    @Transactional
    public ConfiguracionEvaluacionesDto guardar(ConfiguracionEvaluacionesDto request, String actor, String ipOrigen) {
        ConfiguracionEvaluaciones configuracion = repository.findById(CONFIGURACION_ID)
                .orElseGet(this::configuracionDefecto);
        configuracion.setId(CONFIGURACION_ID);
        configuracion.setRatioEstudiantesPorVariante(request.getRatioEstudiantesPorVariante());
        configuracion.setDuracionExamenVirtualMinutos(request.getDuracionExamenVirtualMinutos() != null
                ? request.getDuracionExamenVirtualMinutos() : DURACION_VIRTUAL_POR_DEFECTO);
        configuracion.setCuentaRegresivaInicioVirtualSegundos(request.getCuentaRegresivaInicioVirtualSegundos() != null
                ? request.getCuentaRegresivaInicioVirtualSegundos() : CUENTA_REGRESIVA_VIRTUAL_POR_DEFECTO);
        configuracion.setFormatoHoja(valorODefecto(request.getFormatoHoja(), FORMATO_HOJA_POR_DEFECTO));
        configuracion.setTipoLetra(valorODefecto(request.getTipoLetra(), TIPO_LETRA_POR_DEFECTO));
        configuracion.setTamanoLetraPt(request.getTamanoLetraPt() != null
                ? request.getTamanoLetraPt() : TAMANO_LETRA_POR_DEFECTO);
        configuracion.setEspaciadoLeading(valorODefecto(request.getEspaciadoLeading(), ESPACIADO_LEADING_POR_DEFECTO));
        configuracion.setEstructuraPreguntasJson(serializarEstructura(request.getEstructuraPreguntas()));
        configuracion.setMinutosAntesEntrega(valorORango(request.getMinutosAntesEntrega(), MINUTOS_ENTREGA_POR_DEFECTO, 0, 10080));
        configuracion.setHorasAntesGeneracion(valorORango(request.getHorasAntesGeneracion(), HORAS_GENERACION_POR_DEFECTO, 0, 720));
        configuracion.setHorasPostPatron(valorORango(request.getHorasPostPatron(), HORAS_PATRON_POR_DEFECTO, 0, 720));
        configuracion.setHorasAntesLista(valorORango(request.getHorasAntesLista(), HORAS_LISTA_POR_DEFECTO, 0, 720));
        configuracion.setHorasCandado72(valorORango(request.getHorasCandado72(), HORAS_CANDADO_POR_DEFECTO, 0, 720));
        configuracion.setMinutosMinimosDevolucion(valorORango(request.getMinutosMinimosDevolucion(), MINUTOS_MINIMOS_DEVOLUCION_POR_DEFECTO, 0, 1440));
        configuracion.setExamenEnCurso(valorODefecto(request.getExamenEnCurso(), EXAMEN_EN_CURSO_POR_DEFECTO));
        configuracion.setValidarCuotasGrupos(request.getValidarCuotasGrupos() != null ? request.getValidarCuotasGrupos() : true);
        configuracion.setValidarHabilitacionAlumnos(request.getValidarHabilitacionAlumnos() != null ? request.getValidarHabilitacionAlumnos() : true);
        configuracion.setPermitirDirectorEdicionRoles(request.getPermitirDirectorEdicionRoles() != null ? request.getPermitirDirectorEdicionRoles() : true);
        configuracion.setPermitirDirectorSegundaInstancia(request.getPermitirDirectorSegundaInstancia() != null ? request.getPermitirDirectorSegundaInstancia() : true);
        if (request.getPeriodoEvaluacionDocenteAbierto() != null) {
            configuracion.setPeriodoEvaluacionDocenteAbierto(request.getPeriodoEvaluacionDocenteAbierto());
        }
        configuracion.setActualizadoEn(LocalDateTime.now());
        String actorReal = (actor != null && !actor.isBlank()) ? actor : usuarioValido(request.getActualizadoPor());
        configuracion.setActualizadoPor(actorReal);
        ConfiguracionEvaluaciones guardado = repository.save(configuracion);

        String parcialesInfo = (request.getEstructuraPreguntas() != null && !request.getEstructuraPreguntas().isEmpty())
                ? request.getEstructuraPreguntas().entrySet().stream()
                    .map(e -> e.getKey() + ": " + (e.getValue() != null ? e.getValue().getTotalPreguntas() : "?") + " preg")
                    .collect(java.util.stream.Collectors.joining(", "))
                : "estándar";

        String resumen = String.format("Formato hoja: %s, Tipo letra: %s (%dpt), Examen activo: %s, Preguntas por parcial: [%s], Permitir director edición roles: %s",
                guardado.getFormatoHoja(), guardado.getTipoLetra(), guardado.getTamanoLetraPt(), guardado.getExamenEnCurso(), parcialesInfo, guardado.getPermitirDirectorEdicionRoles());

        AuditoriaUsuario auditoria = new AuditoriaUsuario();
        auditoria.setAccion("CONFIGURACION_EXAMENES_ACTUALIZADA");
        auditoria.setRealizadoPor(actorReal);
        auditoria.setDetalle(resumen.length() > 500 ? resumen.substring(0, 500) : resumen);
        auditoria.setIpOrigen(ipOrigen != null && !ipOrigen.isBlank() ? ipOrigen : "127.0.0.1");
        auditoria.setFechaEvento(LocalDateTime.now());
        auditoriaUsuarioRepository.save(auditoria);

        return mapear(guardado);
    }

    @Transactional(readOnly = true)
    public List<com.xpertiflow.evaluaciones.api.dto.VicerrectorEdicionRolDto> listarVicerrectoresEdicion() {
        return usuarioRepository.findByRolCodigoOrderByNombreCompletoAsc("VICERRECTOR").stream()
                .map(u -> {
                    List<String> sedes = new java.util.ArrayList<>();
                    if (u.getSedesAsignadas() != null && !u.getSedesAsignadas().isBlank()) {
                        sedes.addAll(java.util.Arrays.stream(u.getSedesAsignadas().split(","))
                                .map(String::trim)
                                .filter(s -> !s.isBlank())
                                .toList());
                    }
                    u.getSedes().forEach(s -> {
                        String cod = s.getCodigo().trim();
                        if (!cod.isBlank() && !sedes.contains(cod)) {
                            sedes.add(cod);
                        }
                    });
                    return com.xpertiflow.evaluaciones.api.dto.VicerrectorEdicionRolDto.builder()
                            .id(u.getId())
                            .usuario(u.getUsuario())
                            .ci(u.getCi())
                            .nombreCompleto(u.getNombreCompleto())
                            .sedesAsignadas(sedes)
                            .puedeEditarRolesExamen(u.isPuedeEditarRolesExamen())
                            .puedeAprobarSolicitudesRol(u.isPuedeAprobarSolicitudesRol())
                            .puedeModificarRatificacionDocente(u.isPuedeModificarRatificacionDocente())
                            .build();
                })
                .toList();
    }

    @Transactional
    public com.xpertiflow.evaluaciones.api.dto.VicerrectorEdicionRolDto actualizarPermisoVicerrector(
            Long usuarioId, boolean puedeEditarRoles, String actor, String ipOrigen) {
        com.xpertiflow.evaluaciones.domain.entity.UsuarioSistema usuario = usuarioRepository.findById(usuarioId)
                .orElseThrow(() -> new IllegalArgumentException("Usuario no encontrado con ID: " + usuarioId));
        if (!"VICERRECTOR".equals(usuario.getRolCodigo())) {
            throw new IllegalArgumentException("El usuario especificado no tiene rol de VICERRECTOR");
        }
        usuario.setPuedeEditarRolesExamen(puedeEditarRoles);
        usuario.setActualizadoEn(LocalDateTime.now());
        usuarioRepository.save(usuario);

        AuditoriaUsuario auditoria = new AuditoriaUsuario();
        auditoria.setUsuarioObjetivoId(usuario.getId());
        auditoria.setUsuarioObjetivoCi(usuario.getCi());
        auditoria.setAccion("PERMISO_EDICION_ROLES_ACTUALIZADO");
        auditoria.setRealizadoPor(actor != null ? actor : "SISTEMA");
        auditoria.setDetalle("Se " + (puedeEditarRoles ? "HABILITO" : "DESHABILITO") + " la edicion de roles de examen para el Vicerrector " + usuario.getUsuario() + " (" + usuario.getNombreCompleto() + ")");
        auditoria.setIpOrigen(ipOrigen != null && !ipOrigen.isBlank() ? ipOrigen : "127.0.0.1");
        auditoria.setFechaEvento(LocalDateTime.now());
        auditoriaUsuarioRepository.save(auditoria);

        List<String> sedes = new java.util.ArrayList<>();
        if (usuario.getSedesAsignadas() != null && !usuario.getSedesAsignadas().isBlank()) {
            sedes.addAll(java.util.Arrays.stream(usuario.getSedesAsignadas().split(","))
                    .map(String::trim)
                    .filter(s -> !s.isBlank())
                    .toList());
        }
        usuario.getSedes().forEach(s -> {
            String cod = s.getCodigo().trim();
            if (!cod.isBlank() && !sedes.contains(cod)) {
                sedes.add(cod);
            }
        });

        return com.xpertiflow.evaluaciones.api.dto.VicerrectorEdicionRolDto.builder()
                .id(usuario.getId())
                .usuario(usuario.getUsuario())
                .ci(usuario.getCi())
                .nombreCompleto(usuario.getNombreCompleto())
                .sedesAsignadas(sedes)
                .puedeEditarRolesExamen(usuario.isPuedeEditarRolesExamen())
                .puedeAprobarSolicitudesRol(usuario.isPuedeAprobarSolicitudesRol())
                .puedeModificarRatificacionDocente(usuario.isPuedeModificarRatificacionDocente())
                .build();
    }

    @Transactional
    public com.xpertiflow.evaluaciones.api.dto.VicerrectorEdicionRolDto actualizarPermisoAprobacionVicerrector(
            Long usuarioId, boolean puedeAprobar, String actor, String ipOrigen) {
        com.xpertiflow.evaluaciones.domain.entity.UsuarioSistema usuario = usuarioRepository.findById(usuarioId)
                .orElseThrow(() -> new IllegalArgumentException("Usuario no encontrado con ID: " + usuarioId));
        if (!"VICERRECTOR".equals(usuario.getRolCodigo())) {
            throw new IllegalArgumentException("El usuario especificado no tiene rol de VICERRECTOR");
        }
        usuario.setPuedeAprobarSolicitudesRol(puedeAprobar);
        usuario.setActualizadoEn(LocalDateTime.now());
        usuarioRepository.save(usuario);

        AuditoriaUsuario auditoria = new AuditoriaUsuario();
        auditoria.setUsuarioObjetivoId(usuario.getId());
        auditoria.setUsuarioObjetivoCi(usuario.getCi());
        auditoria.setAccion("PERMISO_APROBACION_ROLES_ACTUALIZADO");
        auditoria.setRealizadoPor(actor != null ? actor : "SISTEMA");
        auditoria.setDetalle("Se " + (puedeAprobar ? "AUTORIZO" : "DESAUTORIZO") + " la aprobacion/rechazo de solicitudes de examen para el Vicerrector " + usuario.getUsuario() + " (" + usuario.getNombreCompleto() + ")");
        auditoria.setIpOrigen(ipOrigen != null && !ipOrigen.isBlank() ? ipOrigen : "127.0.0.1");
        auditoria.setFechaEvento(LocalDateTime.now());
        auditoriaUsuarioRepository.save(auditoria);

        List<String> sedes = new java.util.ArrayList<>();
        if (usuario.getSedesAsignadas() != null && !usuario.getSedesAsignadas().isBlank()) {
            sedes.addAll(java.util.Arrays.stream(usuario.getSedesAsignadas().split(","))
                    .map(String::trim)
                    .filter(s -> !s.isBlank())
                    .toList());
        }
        usuario.getSedes().forEach(s -> {
            String cod = s.getCodigo().trim();
            if (!cod.isBlank() && !sedes.contains(cod)) {
                sedes.add(cod);
            }
        });

        return com.xpertiflow.evaluaciones.api.dto.VicerrectorEdicionRolDto.builder()
                .id(usuario.getId())
                .usuario(usuario.getUsuario())
                .ci(usuario.getCi())
                .nombreCompleto(usuario.getNombreCompleto())
                .sedesAsignadas(sedes)
                .puedeEditarRolesExamen(usuario.isPuedeEditarRolesExamen())
                .puedeAprobarSolicitudesRol(usuario.isPuedeAprobarSolicitudesRol())
                .puedeModificarRatificacionDocente(usuario.isPuedeModificarRatificacionDocente())
                .build();
    }

    @Transactional
    public com.xpertiflow.evaluaciones.api.dto.VicerrectorEdicionRolDto actualizarPermisoRatificacionVicerrector(
            Long usuarioId, boolean puedeRatificar, String actor, String ipOrigen) {
        com.xpertiflow.evaluaciones.domain.entity.UsuarioSistema usuario = usuarioRepository.findById(usuarioId)
                .orElseThrow(() -> new IllegalArgumentException("Usuario no encontrado con ID: " + usuarioId));
        usuario.setPuedeModificarRatificacionDocente(puedeRatificar);
        usuario.setActualizadoEn(LocalDateTime.now());
        usuarioRepository.save(usuario);

        AuditoriaUsuario auditoria = new AuditoriaUsuario();
        auditoria.setUsuarioObjetivoId(usuario.getId());
        auditoria.setUsuarioObjetivoCi(usuario.getCi());
        auditoria.setAccion("PERMISO_RATIFICACION_DOCENTE_ACTUALIZADO");
        auditoria.setRealizadoPor(actor != null ? actor : "SISTEMA");
        auditoria.setDetalle("Se " + (puedeRatificar ? "AUTORIZO" : "DESAUTORIZO") + " la modificacion de ratificaciones para el usuario " + usuario.getUsuario() + " (" + usuario.getNombreCompleto() + ")");
        auditoria.setIpOrigen(ipOrigen != null && !ipOrigen.isBlank() ? ipOrigen : "127.0.0.1");
        auditoria.setFechaEvento(LocalDateTime.now());
        auditoriaUsuarioRepository.save(auditoria);

        List<String> sedes = new java.util.ArrayList<>();
        if (usuario.getSedesAsignadas() != null && !usuario.getSedesAsignadas().isBlank()) {
            sedes.addAll(java.util.Arrays.stream(usuario.getSedesAsignadas().split(","))
                    .map(String::trim)
                    .filter(s -> !s.isBlank())
                    .toList());
        }
        usuario.getSedes().forEach(s -> {
            String cod = s.getCodigo().trim();
            if (!cod.isBlank() && !sedes.contains(cod)) {
                sedes.add(cod);
            }
        });

        return com.xpertiflow.evaluaciones.api.dto.VicerrectorEdicionRolDto.builder()
                .id(usuario.getId())
                .usuario(usuario.getUsuario())
                .ci(usuario.getCi())
                .nombreCompleto(usuario.getNombreCompleto())
                .sedesAsignadas(sedes)
                .puedeEditarRolesExamen(usuario.isPuedeEditarRolesExamen())
                .puedeAprobarSolicitudesRol(usuario.isPuedeAprobarSolicitudesRol())
                .puedeModificarRatificacionDocente(usuario.isPuedeModificarRatificacionDocente())
                .build();
    }

    private ConfiguracionEvaluaciones configuracionDefecto() {
        ConfiguracionEvaluaciones configuracion = new ConfiguracionEvaluaciones();
        configuracion.setId(CONFIGURACION_ID);
        configuracion.setRatioEstudiantesPorVariante(RATIO_POR_DEFECTO);
        configuracion.setDuracionExamenVirtualMinutos(DURACION_VIRTUAL_POR_DEFECTO);
        configuracion.setCuentaRegresivaInicioVirtualSegundos(CUENTA_REGRESIVA_VIRTUAL_POR_DEFECTO);
        configuracion.setFormatoHoja(FORMATO_HOJA_POR_DEFECTO);
        configuracion.setTipoLetra(TIPO_LETRA_POR_DEFECTO);
        configuracion.setTamanoLetraPt(TAMANO_LETRA_POR_DEFECTO);
        configuracion.setEspaciadoLeading(ESPACIADO_LEADING_POR_DEFECTO);
        configuracion.setEstructuraPreguntasJson(serializarEstructura(null));
        configuracion.setMinutosAntesEntrega(MINUTOS_ENTREGA_POR_DEFECTO);
        configuracion.setHorasAntesGeneracion(HORAS_GENERACION_POR_DEFECTO);
        configuracion.setHorasPostPatron(HORAS_PATRON_POR_DEFECTO);
        configuracion.setHorasAntesLista(HORAS_LISTA_POR_DEFECTO);
        configuracion.setHorasCandado72(HORAS_CANDADO_POR_DEFECTO);
        configuracion.setMinutosMinimosDevolucion(MINUTOS_MINIMOS_DEVOLUCION_POR_DEFECTO);
        configuracion.setExamenEnCurso(EXAMEN_EN_CURSO_POR_DEFECTO);
        configuracion.setValidarCuotasGrupos(true);
        configuracion.setValidarHabilitacionAlumnos(true);
        configuracion.setPermitirDirectorEdicionRoles(true);
        configuracion.setPermitirDirectorSegundaInstancia(true);
        configuracion.setPeriodoEvaluacionDocenteAbierto(true);
        configuracion.setActualizadoPor("ADMIN_EVALUACIONES");
        configuracion.setActualizadoEn(LocalDateTime.now());
        return configuracion;
    }

    private ConfiguracionEvaluacionesDto mapear(ConfiguracionEvaluaciones configuracion) {
        ConfiguracionEvaluacionesDto dto = new ConfiguracionEvaluacionesDto();
        dto.setRatioEstudiantesPorVariante(configuracion.getRatioEstudiantesPorVariante());
        dto.setDuracionExamenVirtualMinutos(configuracion.getDuracionExamenVirtualMinutos() != null
                ? configuracion.getDuracionExamenVirtualMinutos() : DURACION_VIRTUAL_POR_DEFECTO);
        dto.setCuentaRegresivaInicioVirtualSegundos(configuracion.getCuentaRegresivaInicioVirtualSegundos() != null
                ? configuracion.getCuentaRegresivaInicioVirtualSegundos() : CUENTA_REGRESIVA_VIRTUAL_POR_DEFECTO);
        dto.setFormatoHoja(valorODefecto(configuracion.getFormatoHoja(), FORMATO_HOJA_POR_DEFECTO));
        dto.setTipoLetra(valorODefecto(configuracion.getTipoLetra(), TIPO_LETRA_POR_DEFECTO));
        dto.setTamanoLetraPt(configuracion.getTamanoLetraPt() != null
                ? configuracion.getTamanoLetraPt() : TAMANO_LETRA_POR_DEFECTO);
        dto.setEspaciadoLeading(valorODefecto(configuracion.getEspaciadoLeading(), ESPACIADO_LEADING_POR_DEFECTO));
        dto.setEstructuraPreguntas(deserializarEstructura(configuracion.getEstructuraPreguntasJson()));
        dto.setMinutosAntesEntrega(valorORango(configuracion.getMinutosAntesEntrega(), MINUTOS_ENTREGA_POR_DEFECTO, 0, 10080));
        dto.setHorasAntesGeneracion(valorORango(configuracion.getHorasAntesGeneracion(), HORAS_GENERACION_POR_DEFECTO, 0, 720));
        dto.setHorasPostPatron(valorORango(configuracion.getHorasPostPatron(), HORAS_PATRON_POR_DEFECTO, 0, 720));
        dto.setHorasAntesLista(valorORango(configuracion.getHorasAntesLista(), HORAS_LISTA_POR_DEFECTO, 0, 720));
        dto.setHorasCandado72(valorORango(configuracion.getHorasCandado72(), HORAS_CANDADO_POR_DEFECTO, 0, 720));
        dto.setMinutosMinimosDevolucion(valorORango(configuracion.getMinutosMinimosDevolucion(), MINUTOS_MINIMOS_DEVOLUCION_POR_DEFECTO, 0, 1440));
        dto.setExamenEnCurso(valorODefecto(configuracion.getExamenEnCurso(), EXAMEN_EN_CURSO_POR_DEFECTO));
        dto.setValidarCuotasGrupos(configuracion.getValidarCuotasGrupos() != null ? configuracion.getValidarCuotasGrupos() : true);
        dto.setValidarHabilitacionAlumnos(configuracion.getValidarHabilitacionAlumnos() != null ? configuracion.getValidarHabilitacionAlumnos() : true);
        dto.setPermitirDirectorEdicionRoles(configuracion.getPermitirDirectorEdicionRoles() != null ? configuracion.getPermitirDirectorEdicionRoles() : true);
        dto.setPermitirDirectorSegundaInstancia(configuracion.getPermitirDirectorSegundaInstancia() != null ? configuracion.getPermitirDirectorSegundaInstancia() : true);
        dto.setPeriodoEvaluacionDocenteAbierto(configuracion.getPeriodoEvaluacionDocenteAbierto() != null ? configuracion.getPeriodoEvaluacionDocenteAbierto() : true);
        dto.setActualizadoEn(configuracion.getActualizadoEn());
        dto.setActualizadoPor(configuracion.getActualizadoPor());
        return dto;
    }

    private String usuarioValido(String usuario) {
        return usuario == null || usuario.isBlank() ? "ADMIN_EVALUACIONES" : usuario.trim();
    }

    private String valorODefecto(String valor, String defecto) {
        return valor == null || valor.isBlank() ? defecto : valor.trim();
    }

    private int valorORango(Integer valor, int defecto, int minimo, int maximo) {
        if (valor == null) return defecto;
        return Math.min(maximo, Math.max(minimo, valor));
    }

    private Map<String, ConfiguracionParcialDto> estructuraDefecto() {
        Map<String, ConfiguracionParcialDto> estructura = new LinkedHashMap<>();
        // Parámetros: total, facil, medio, dificil, bancoTotal, bancoFacil, bancoMedio, bancoDificil, bancoG1, bancoG2, bancoG3, cuotaHabilitacion
        estructura.put("1P", parcial(30, 7, 16, 7, 60, 15, 30, 15, 15, 30, 15, 0));
        estructura.put("2P", parcial(30, 7, 16, 7, 60, 15, 30, 15, 15, 30, 15, 0));
        estructura.put("FINAL", parcial(60, 15, 30, 15, 120, 30, 60, 30, 30, 60, 30, 0));
        estructura.put("2DA_INSTANCIA", parcial(51, 10, 26, 15, 100, 20, 50, 30, 25, 50, 25, 0));
        return estructura;
    }

    private ConfiguracionParcialDto parcial(int total, int facil, int medio, int dificil,
                                            int bancoTotal, int bancoFacil, int bancoMedio, int bancoDificil,
                                            int bancoG1, int bancoG2, int bancoG3,
                                            int cuotaHabilitacion) {
        ConfiguracionParcialDto dto = new ConfiguracionParcialDto();
        dto.setTotalPreguntas(total);
        dto.setFacil(facil);
        dto.setMedio(medio);
        dto.setDificil(dificil);
        dto.setBancoTotal(bancoTotal);
        dto.setBancoFacil(bancoFacil);
        dto.setBancoMedio(bancoMedio);
        dto.setBancoDificil(bancoDificil);
        dto.setBancoG1(bancoG1);
        dto.setBancoG2(bancoG2);
        dto.setBancoG3(bancoG3);
        dto.setCuotaHabilitacion(cuotaHabilitacion);
        return dto;
    }

    private Map<String, ConfiguracionParcialDto> normalizarEstructura(Map<String, ConfiguracionParcialDto> recibida) {
        Map<String, ConfiguracionParcialDto> resultado = estructuraDefecto();
        if (recibida == null) return resultado;
        for (Map.Entry<String, ConfiguracionParcialDto> entry : recibida.entrySet()) {
            String clave = normalizarClave(entry.getKey());
            ConfiguracionParcialDto valor = entry.getValue();
            if (!resultado.containsKey(clave) || valor == null) continue;
            ConfiguracionParcialDto def = resultado.get(clave);

            int total = valorORango(valor.getTotalPreguntas(), def.getTotalPreguntas(), 1, 1000);
            int facil = valorORango(valor.getFacil(), def.getFacil(), 0, 1000);
            int medio = valorORango(valor.getMedio(), def.getMedio(), 0, 1000);
            int dificil = valorORango(valor.getDificil(), def.getDificil(), 0, 1000);
            if (facil + medio + dificil != total) {
                throw new IllegalArgumentException("La distribución de examen de " + clave + " debe sumar el total de preguntas (" + total + ")");
            }

            int bTotal = valorORango(valor.getBancoTotal(), def.getBancoTotal(), 1, 2000);
            int bFacil = valorORango(valor.getBancoFacil(), def.getBancoFacil(), 0, 1000);
            int bMedio = valorORango(valor.getBancoMedio(), def.getBancoMedio(), 0, 1000);
            int bDificil = valorORango(valor.getBancoDificil(), def.getBancoDificil(), 0, 1000);

            int bG1 = valorORango(valor.getBancoG1(), def.getBancoG1(), 0, 1000);
            int bG2 = valorORango(valor.getBancoG2(), def.getBancoG2(), 0, 1000);
            int bG3 = valorORango(valor.getBancoG3(), def.getBancoG3(), 0, 1000);

            int cuotaHab = valorORango(valor.getCuotaHabilitacion(), def.getCuotaHabilitacion() != null ? def.getCuotaHabilitacion() : 0, 0, 5);

            resultado.put(clave, parcial(total, facil, medio, dificil, bTotal, bFacil, bMedio, bDificil, bG1, bG2, bG3, cuotaHab));
        }
        return resultado;
    }

    private String serializarEstructura(Map<String, ConfiguracionParcialDto> estructura) {
        try {
            return objectMapper.writeValueAsString(normalizarEstructura(estructura));
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("No se pudo guardar la estructura de preguntas", exception);
        }
    }

    private Map<String, ConfiguracionParcialDto> deserializarEstructura(String json) {
        if (json == null || json.isBlank()) return estructuraDefecto();
        try {
            return normalizarEstructura(objectMapper.readValue(json, new TypeReference<Map<String, ConfiguracionParcialDto>>() {}));
        } catch (JsonProcessingException | RuntimeException exception) {
            return estructuraDefecto();
        }
    }

    private String normalizarClave(String clave) {
        if (clave == null) return "";
        return clave.toUpperCase()
                .replace("º", "")
                .replace("°", "")
                .replace(" ", "_")
                .replace("Á", "A")
                .replace("É", "E")
                .replace("Í", "I")
                .replace("Ó", "O")
                .replace("Ú", "U")
                .replace("2DA_INSTANCIA", "2DA_INSTANCIA");
    }
}
