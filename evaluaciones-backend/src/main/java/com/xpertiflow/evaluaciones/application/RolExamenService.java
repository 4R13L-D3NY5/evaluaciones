package com.xpertiflow.evaluaciones.application;

import com.xpertiflow.evaluaciones.api.dto.AuditoriaResponseDto;
import com.xpertiflow.evaluaciones.api.dto.RolExamenRequestDto;
import com.xpertiflow.evaluaciones.api.dto.RolExamenResponseDto;
import com.xpertiflow.evaluaciones.api.dto.RestablecerRolRequestDto;
import com.xpertiflow.evaluaciones.api.dto.RestaurarRolRequestDto;
import com.xpertiflow.evaluaciones.api.dto.TransicionEstadoRequestDto;
import com.xpertiflow.evaluaciones.api.mapper.RolExamenMapper;
import com.xpertiflow.evaluaciones.domain.entity.AuditoriaEvaluacion;
import com.xpertiflow.evaluaciones.domain.entity.RolExamen;
import com.xpertiflow.evaluaciones.domain.enums.EstadoFlujo;
import com.xpertiflow.evaluaciones.domain.enums.ModalidadExamen;
import com.xpertiflow.evaluaciones.domain.enums.TipoParcial;
import com.xpertiflow.evaluaciones.domain.repository.AuditoriaEvaluacionRepository;
import com.xpertiflow.evaluaciones.domain.repository.BancoPreguntasRepository;
import com.xpertiflow.evaluaciones.domain.repository.DocumentoExamenSinCartillaRepository;
import com.xpertiflow.evaluaciones.domain.entity.VerificacionExamen;
import com.xpertiflow.evaluaciones.domain.repository.HistorialVerificacionRepository;
import com.xpertiflow.evaluaciones.domain.repository.RolExamenRepository;
import com.xpertiflow.evaluaciones.domain.repository.VerificacionExamenRepository;
import com.xpertiflow.evaluaciones.api.dto.gateway.GroupItemDto;
import com.xpertiflow.evaluaciones.api.dto.gateway.CourseDto;
import com.xpertiflow.evaluaciones.api.dto.ReprogramarRangoRequestDto;
import com.xpertiflow.evaluaciones.api.dto.ReprogramarRangoResponseDto;
import com.xpertiflow.evaluaciones.infrastructure.gateway.UnitepcGatewayClient;
import com.xpertiflow.evaluaciones.domain.entity.SalaExamenVirtual;
import com.xpertiflow.evaluaciones.domain.repository.ExamenVarianteRepository;
import com.xpertiflow.evaluaciones.domain.repository.CalificacionOmrRepository;
import com.xpertiflow.evaluaciones.domain.repository.MapeoEstudianteVarianteRepository;
import com.xpertiflow.evaluaciones.domain.repository.SalaExamenVirtualRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.xpertiflow.evaluaciones.api.dto.ConciliacionEntregaResponseDto;
import com.xpertiflow.evaluaciones.api.dto.ConfiguracionEvaluacionesDto;
import com.xpertiflow.evaluaciones.api.dto.ConfiguracionParcialDto;
import com.xpertiflow.evaluaciones.api.dto.gateway.StudentItemDto;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class RolExamenService {

    private static final String ACCION_IMPRESION_MARCAS = "IMPRESION_MARCAS_OMR";
    private static final String ACCION_IMPRESION_LISTA = "IMPRESION_LISTA_ESTUDIANTES";

    private final RolExamenRepository rolExamenRepository;
    private final AuditoriaEvaluacionRepository auditoriaRepository;
    private final BancoPreguntasRepository bancoPreguntasRepository;
    private final DocumentoExamenSinCartillaRepository documentoSinCartillaRepository;
    private final VerificacionExamenRepository verificacionExamenRepository;
    private final HistorialVerificacionRepository historialVerificacionRepository;
    private final RolExamenMapper mapper;
    private final UnitepcGatewayClient unitepcGatewayClient;
    private final AccesoAcademicoService accesoAcademicoService;
    private final VerificacionPoliticaService verificacionPoliticaService;
    private final PoliticaTiempoEvaluacionesService politicaTiempoEvaluacionesService;
    private final SalaExamenVirtualRepository salaVirtualRepository;
    private final ExamenVarianteRepository varianteRepository;
    private final MapeoEstudianteVarianteRepository mapeoRepository;
    private final CalificacionOmrRepository calificacionOmrRepository;
    private final ConfiguracionEvaluacionesService configuracionEvaluacionesService;
    private final ObjectMapper objectMapper;

    private static final long CACHE_GRUPOS_SEA_MILLIS = 600_000L; // 10 minutos para proteger el gateway ante concurrencia
    private volatile List<GroupItemDto> gruposSeaCache = List.of();
    private volatile long gruposSeaCacheAt;

    // Máquina de estados: de -> conjunto de estados permitidos
    private static final Map<EstadoFlujo, Set<EstadoFlujo>> TRANSICIONES_VALIDAS = Map.of(
            EstadoFlujo.PROGRAMADO, Set.of(EstadoFlujo.VALIDADO, EstadoFlujo.SUSPENDIDO),
            EstadoFlujo.VALIDADO, Set.of(EstadoFlujo.GENERADO, EstadoFlujo.SUSPENDIDO),
            EstadoFlujo.GENERADO, Set.of(EstadoFlujo.IMPRESO, EstadoFlujo.SUSPENDIDO),
            EstadoFlujo.IMPRESO, Set.of(EstadoFlujo.ENTREGADO, EstadoFlujo.SUSPENDIDO),
            EstadoFlujo.ENTREGADO, Set.of(EstadoFlujo.DEVUELTO, EstadoFlujo.SUSPENDIDO),
            EstadoFlujo.DEVUELTO, Set.of(EstadoFlujo.PENDIENTE_NOTAS, EstadoFlujo.SUSPENDIDO),
            EstadoFlujo.PENDIENTE_NOTAS, Set.of(EstadoFlujo.CALIFICADO, EstadoFlujo.SUSPENDIDO),
            EstadoFlujo.CALIFICADO, Set.of(EstadoFlujo.CONFIRMADO, EstadoFlujo.SUSPENDIDO),
            EstadoFlujo.SUSPENDIDO, Set.of(EstadoFlujo.PROGRAMADO)
    );

    private static final Set<EstadoFlujo> ESTADOS_POSTERIORES_A_VALIDADO = Set.of(
            EstadoFlujo.GENERADO,
            EstadoFlujo.IMPRESO,
            EstadoFlujo.ENTREGADO,
            EstadoFlujo.DEVUELTO,
            EstadoFlujo.PENDIENTE_NOTAS,
            EstadoFlujo.CALIFICADO,
            EstadoFlujo.CONFIRMADO
    );

    @Transactional(readOnly = true)
    public List<RolExamenResponseDto> listarTodos() {
        return listarFiltrado(null, null);
    }

    @Transactional(readOnly = true)
    public List<RolExamenResponseDto> listarFiltrado(String sedeCodigo, String carreraCodigo) {
        return listarFiltrado(sedeCodigo, carreraCodigo, null);
    }

    @Transactional(readOnly = true)
    public List<RolExamenResponseDto> listarFiltrado(String sedeCodigo, String carreraCodigo, Authentication authentication) {
        return listarFiltrado(sedeCodigo, carreraCodigo, null, authentication);
    }

    @Transactional(readOnly = true)
    public List<RolExamenResponseDto> listarFiltrado(String sedeCodigo,
                                                      String carreraCodigo,
                                                      String campus,
                                                      Authentication authentication) {
        List<RolExamen> roles;
        boolean tieneSede = sedeCodigo != null && !sedeCodigo.isBlank();
        boolean tieneCarrera = carreraCodigo != null && !carreraCodigo.isBlank();

        if (tieneSede && tieneCarrera) {
            roles = rolExamenRepository.findBySedeCodigoAndCarreraCodigo(sedeCodigo, carreraCodigo);
        } else if (tieneSede) {
            roles = rolExamenRepository.findBySedeCodigo(sedeCodigo);
        } else if (tieneCarrera) {
            roles = rolExamenRepository.findByCarreraCodigo(carreraCodigo);
        } else {
            roles = rolExamenRepository.findAll();
        }

        if (campus != null && !campus.isBlank()) {
            roles = roles.stream()
                    .filter(rol -> mismoTexto(rol.getCampus(), campus))
                    .toList();
        }

        List<RolExamen> rolesVisibles = authentication == null
                ? roles
                : accesoAcademicoService.filtrarRolesParaUsuario(roles, authentication);
        rolesVisibles = politicaTiempoEvaluacionesService
                .filtrarListaParaPersonal(rolesVisibles, authentication);
        return mapearRolesConDocenteOficial(rolesVisibles);
    }

    @Transactional(readOnly = true)
    public RolExamenResponseDto obtenerPorId(String id) {
        return obtenerPorId(id, null);
    }

    @Transactional(readOnly = true)
    public RolExamenResponseDto obtenerPorId(String id, Authentication authentication) {
        RolExamen rol = rolExamenRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + id));

        if (authentication != null && !accesoAcademicoService.puedeAcceder(rol, authentication)) {
            throw new org.springframework.security.access.AccessDeniedException("No tienes acceso a esta asignatura o grupo");
        }
        return mapearRolConDocenteOficial(rol);
    }

    @Transactional
    public RolExamenResponseDto crear(RolExamenRequestDto dto) {
        return crear(dto, null);
    }

    @Transactional
    public RolExamenResponseDto crear(RolExamenRequestDto dto, Authentication authentication) {
        if (authentication != null && !politicaTiempoEvaluacionesService.esAdministrador(authentication)) {
            politicaTiempoEvaluacionesService.exigirCreacionPermitida(dto, authentication);
            if (!accesoAcademicoService.puedeConsultarCarrera(dto.getSedeCodigo(), dto.getCarreraCodigo(), authentication)) {
                throw new org.springframework.security.access.AccessDeniedException(
                        "No tienes permiso para programar exámenes en la sede o carrera seleccionada");
            }
            politicaTiempoEvaluacionesService.exigirFechaHoraPermitidaPorCandado(dto.getFecha(), dto.getHorario(), authentication);
        }
        normalizarModalidadVigente(dto);
        RolExamen previsualizacion = mapper.toEntity(dto);
        GroupItemDto grupoOficial = resolverGrupoOficialDesdeSea(previsualizacion);
        aplicarDocenteOficial(previsualizacion, grupoOficial);
        dto.setSeaGroupId(previsualizacion.getSeaGroupId());
        if (dto.getTipoParcial() == TipoParcial.SEGUNDA_INSTANCIA) {
            Optional<RolExamen> segundaInstanciaExistente = buscarProgramacionVigente(dto);
            if (segundaInstanciaExistente.isPresent()) {
                RolExamen existente = segundaInstanciaExistente.get();
                throw new IllegalArgumentException("El grupo " + dto.getGrupo()
                        + " de " + dto.getMateriaCodigo()
                        + " ya tiene una 2da Instancia activa (fecha " + existente.getFechaDisplay()
                        + ", estado " + existente.getEstadoFlujo()
                        + "). Solo se permite una 2da Instancia por grupo.");
            }
        }
        if (dto.isImportacion()) {
            Optional<RolExamen> programacionExistente = buscarProgramacionVigente(dto);
            if (programacionExistente.isPresent()) {
                RolExamen rolExistente = programacionExistente.get();
                if (rolExistente.getEstadoFlujo() == EstadoFlujo.PROGRAMADO
                        || rolExistente.getEstadoFlujo() == EstadoFlujo.VALIDADO) {
                    // La importación actualiza el registro vigente y conserva su
                    // estado, banco asociado, hash y trazabilidad.
                    dto.setId(rolExistente.getId());
                    return actualizar(rolExistente.getId(), dto, authentication);
                }
                throw new IllegalArgumentException("El grupo " + dto.getGrupo() + " ya tiene una programación para "
                        + dto.getTipoParcial() + " en estado " + rolExistente.getEstadoFlujo()
                        + ". La importación no puede modificar un examen que ya avanzó en el flujo.");
            }
        }
        int version = siguienteVersion(dto);
        dto.setVersion(version);
        dto.setId(construirId(dto, version));
        while (rolExamenRepository.existsById(dto.getId())) {
            version++;
            dto.setVersion(version);
            dto.setId(construirId(dto, version));
        }
        RolExamen entity = mapper.toEntity(dto);
        entity.setSeaGroupId(previsualizacion.getSeaGroupId());
        aplicarDocenteOficial(entity, grupoOficial);
        entity.setEstadoFlujo(EstadoFlujo.PROGRAMADO);
        entity.setDia(nombreDiaSemana(dto.getFecha()));
        entity.setFechaDisplay(formatearFecha(dto.getFecha()));
        RolExamen guardado = rolExamenRepository.save(entity);
        registrarAuditoria(guardado, null, EstadoFlujo.PROGRAMADO, "CREACION_ROL_EXAMEN",
                actor(authentication, null), "127.0.0.1");
        return mapper.toResponseDto(guardado);
    }

    @Transactional
    public RolExamenResponseDto actualizar(String id, RolExamenRequestDto dto) {
        return actualizar(id, dto, null);
    }

    @Transactional
    public RolExamenResponseDto actualizar(String id, RolExamenRequestDto dto,
                                           Authentication authentication) {
        if (!id.equals(dto.getId())) {
            throw new RuntimeException("El id del rol de examen no coincide con el id de la solicitud");
        }

        RolExamen rol = rolExamenRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + id));


        if (dto.getSedeCodigo() != null && rol.getSedeCodigo() != null
                && !rol.getSedeCodigo().equalsIgnoreCase(dto.getSedeCodigo().trim())) {
            throw new IllegalArgumentException("No se puede sobrescribir un rol de otra sede ("
                    + rol.getSedeCodigo() + " vs " + dto.getSedeCodigo() + ").");
        }
        if (dto.getCarreraCodigo() != null && rol.getCarreraCodigo() != null
                && !rol.getCarreraCodigo().equalsIgnoreCase(dto.getCarreraCodigo().trim())) {
            throw new IllegalArgumentException("No se puede sobrescribir un rol de otra carrera ("
                    + rol.getCarreraCodigo() + " vs " + dto.getCarreraCodigo() + ").");
        }

        boolean esAdmin = politicaTiempoEvaluacionesService.esAdministrador(authentication);

        if (!esAdmin && rol.getEstadoFlujo() != EstadoFlujo.PROGRAMADO && rol.getEstadoFlujo() != EstadoFlujo.VALIDADO) {
            throw new RuntimeException("Solo se puede editar un rol de examen en estado PROGRAMADO o VALIDADO");
        }

        politicaTiempoEvaluacionesService.exigirEdicionPermitida(rol, dto.getFecha(), dto.getHorario(), authentication);

        LocalDate fechaAnterior = rol.getFecha();
        boolean fechaCambiada = fechaAnterior != null && !fechaAnterior.equals(dto.getFecha());
        boolean esEstadoAvanzado = rol.getEstadoFlujo() != EstadoFlujo.PROGRAMADO && rol.getEstadoFlujo() != EstadoFlujo.VALIDADO;

        normalizarModalidadVigente(dto);
        RolExamen previsualizacion = mapper.toEntity(dto);
        previsualizacion.setId(id);
        GroupItemDto grupoOficial = resolverGrupoOficialDesdeSea(previsualizacion);
        mapper.updateEntity(dto, rol);
        rol.setSeaGroupId(previsualizacion.getSeaGroupId());
        aplicarDocenteOficial(rol, grupoOficial);
        rol.setDia(nombreDiaSemana(dto.getFecha()));
        rol.setFechaDisplay(formatearFecha(dto.getFecha()));
        RolExamen guardado = rolExamenRepository.save(rol);

        String accionAuditoria = (esAdmin && esEstadoAvanzado)
                ? "REPROGRAMACION_FECHA_ADMINISTRADOR"
                : (fechaCambiada ? "REPROGRAMACION_FECHA_ROL" : "ACTUALIZACION_ROL_EXAMEN");

        String motivoAuditoria = fechaCambiada
                ? "Cambio de fecha: " + fechaAnterior + " -> " + dto.getFecha() + " (Estado: " + rol.getEstadoFlujo() + ")"
                : "Actualización de parámetros del rol";

        registrarAuditoria(guardado, rol.getEstadoFlujo(), rol.getEstadoFlujo(),
                accionAuditoria, actor(authentication, null), "127.0.0.1", motivoAuditoria);
        return mapper.toResponseDto(guardado);
    }

    private void normalizarModalidadVigente(RolExamenRequestDto dto) {
        if (dto.getModalidad() == null) {
            dto.setModalidad(com.xpertiflow.evaluaciones.domain.enums.ModalidadExamen.PRESENCIAL_CARTILLA);
        }
    }

    private List<RolExamenResponseDto> mapearRolesConDocenteOficial(List<RolExamen> roles) {
        if (roles.isEmpty()) {
            return List.of();
        }
        Map<String, GroupItemDto> gruposOficiales = resolverGruposOficiales(roles);
        Set<String> rolesIds = roles.stream().map(RolExamen::getId).collect(Collectors.toSet());
        Map<String, com.xpertiflow.evaluaciones.domain.entity.BancoPreguntas> bancosPorRol =
                bancoPreguntasRepository.findByRolExamenIdIn(rolesIds)
                        .stream()
                        .collect(Collectors.toMap(
                                com.xpertiflow.evaluaciones.domain.entity.BancoPreguntas::getRolExamenId,
                                b -> b,
                                (b1, b2) -> b1));
        Map<String, VerificacionExamen> verificaciones = verificacionExamenRepository.findByRolExamenIdIn(rolesIds)
                .stream()
                .collect(Collectors.toMap(VerificacionExamen::getRolExamenId, v -> v, (v1, v2) -> v1));
        Map<String, Integer> conteoRezagados = contarRezagadosPorRoles(rolesIds);

        return roles.stream()
                .map(rol -> {
                    com.xpertiflow.evaluaciones.domain.entity.BancoPreguntas banco = bancosPorRol.get(rol.getId());
                    RolExamenResponseDto dto = mapearRol(rol, gruposOficiales.get(rol.getId()), banco != null,
                            verificacionPoliticaService.requiere(rol), verificaciones.get(rol.getId()));
                    completarOrigenBancoSegundaInstancia(dto, rol, banco);
                    int cantRezagados = conteoRezagados.getOrDefault(rol.getId(), 0);
                    dto.setCantidadRezagados(cantRezagados);
                    dto.setTieneRezagados(cantRezagados > 0);
                    return dto;
                })
                .collect(Collectors.toList());
    }

    private RolExamenResponseDto mapearRolConDocenteOficial(RolExamen rol) {
        Map<String, GroupItemDto> gruposOficiales = resolverGruposOficiales(List.of(rol));
        com.xpertiflow.evaluaciones.domain.entity.BancoPreguntas banco =
                bancoPreguntasRepository.findTopByRolExamenIdOrderByFechaAprobacionDesc(rol.getId()).orElse(null);
        boolean tieneBanco = banco != null;
        boolean requiereVerif = verificacionPoliticaService.requiere(rol);
        VerificacionExamen verificacion = requiereVerif
                ? verificacionExamenRepository.findByRolExamenId(rol.getId()).orElse(null)
                : null;
        RolExamenResponseDto dto = mapearRol(rol, gruposOficiales.get(rol.getId()), tieneBanco, requiereVerif, verificacion);
        completarOrigenBancoSegundaInstancia(dto, rol, banco);
        int cantRezagados = contarRezagadosPorRoles(Set.of(rol.getId())).getOrDefault(rol.getId(), 0);
        dto.setCantidadRezagados(cantRezagados);
        dto.setTieneRezagados(cantRezagados > 0);
        return dto;
    }

    private Map<String, Integer> contarRezagadosPorRoles(Set<String> rolesIds) {
        if (rolesIds == null || rolesIds.isEmpty()) {
            return Map.of();
        }
        Map<String, Set<String>> codigosPorRol = new HashMap<>();
        if (mapeoRepository != null) {
            List<com.xpertiflow.evaluaciones.domain.entity.MapeoEstudianteVariante> mapeosRezagados =
                    mapeoRepository.findByRolExamenIdInAndEsRezagadoTrue(rolesIds);
            if (mapeosRezagados != null) {
                for (com.xpertiflow.evaluaciones.domain.entity.MapeoEstudianteVariante m : mapeosRezagados) {
                    if (m.getRolExamenId() != null && m.getCodigoEstudiante() != null && !m.getCodigoEstudiante().isBlank()) {
                        codigosPorRol.computeIfAbsent(m.getRolExamenId(), k -> new HashSet<>())
                                .add(m.getCodigoEstudiante().trim());
                    }
                }
            }
        }
        if (calificacionOmrRepository != null) {
            List<com.xpertiflow.evaluaciones.domain.entity.CalificacionOmr> califsReprog =
                    calificacionOmrRepository.findByRolExamenIdInAndEsReprogramadoTrue(rolesIds);
            if (califsReprog != null) {
                for (com.xpertiflow.evaluaciones.domain.entity.CalificacionOmr c : califsReprog) {
                    if (c.getRolExamenId() != null && c.getCodigoEstudiante() != null && !c.getCodigoEstudiante().isBlank()) {
                        codigosPorRol.computeIfAbsent(c.getRolExamenId(), k -> new HashSet<>())
                                .add(c.getCodigoEstudiante().trim());
                    }
                }
            }
        }
        Map<String, Integer> resultado = new HashMap<>();
        codigosPorRol.forEach((rolIdKey, codigos) -> resultado.put(rolIdKey, codigos.size()));
        return resultado;
    }

    @Transactional(readOnly = true)
    public List<com.xpertiflow.evaluaciones.api.dto.EstudianteRezagadoDto> listarEstudiantesRezagados(
            String rolExamenId,
            Authentication authentication) {
        RolExamen rol = rolExamenRepository.findById(rolExamenId)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + rolExamenId));
        if (authentication != null && !accesoAcademicoService.puedeAcceder(rol, authentication)) {
            throw new org.springframework.security.access.AccessDeniedException("No tienes acceso a esta asignatura o grupo");
        }

        List<com.xpertiflow.evaluaciones.domain.entity.MapeoEstudianteVariante> mapeosRezagados =
                mapeoRepository != null ? mapeoRepository.findByRolExamenIdAndEsRezagadoTrue(rolExamenId) : List.of();
        List<com.xpertiflow.evaluaciones.domain.entity.CalificacionOmr> todasCalificaciones =
                calificacionOmrRepository != null ? calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolExamenId) : List.of();

        Map<String, com.xpertiflow.evaluaciones.domain.entity.CalificacionOmr> califPorCodigo = new HashMap<>();
        for (com.xpertiflow.evaluaciones.domain.entity.CalificacionOmr c : todasCalificaciones) {
            if (c.getCodigoEstudiante() != null) {
                califPorCodigo.put(c.getCodigoEstudiante().trim(), c);
            }
        }

        Map<String, com.xpertiflow.evaluaciones.api.dto.EstudianteRezagadoDto> consolidado = new LinkedHashMap<>();
        for (com.xpertiflow.evaluaciones.domain.entity.MapeoEstudianteVariante m : mapeosRezagados) {
            String codigo = m.getCodigoEstudiante() == null ? "" : m.getCodigoEstudiante().trim();
            if (codigo.isBlank()) continue;
            com.xpertiflow.evaluaciones.domain.entity.CalificacionOmr c = califPorCodigo.get(codigo);
            String nombre = java.util.stream.Stream.of(m.getNombres(), m.getApellidoPaterno(), m.getApellidoMaterno())
                    .filter(s -> s != null && !s.isBlank())
                    .collect(Collectors.joining(" "));
            consolidado.put(codigo, com.xpertiflow.evaluaciones.api.dto.EstudianteRezagadoDto.builder()
                    .codigoEstudiante(codigo)
                    .nombreCompleto(nombre)
                    .origen("ESCRITO_REZAGADO")
                    .letraVariante(m.getLetraVariante())
                    .fechaGeneracionRezagado(m.getFechaGeneracionRezagado())
                    .generadoPor(m.getRezagadoGeneradoPor())
                    .fechaExamenReprogramado(c != null ? c.getFechaExamenReprogramado() : null)
                    .motivoReprogramacion(c != null ? c.getMotivoReprogramacion() : null)
                    .notaSobre60(c != null ? c.getNotaSobre60() : null)
                    .notaSobre100(c != null ? c.getNotaSobre100() : null)
                    .estadoCalificacion(c != null ? c.getEstadoCalificacion() : "PENDIENTE")
                    .sincronizadoSea(c != null && Boolean.TRUE.equals(c.getSincronizadoSea()))
                    .cuadernilloPdfPath(m.getCuadernilloIndividualPdf())
                    .build());
        }

        for (com.xpertiflow.evaluaciones.domain.entity.CalificacionOmr c : todasCalificaciones) {
            if (!Boolean.TRUE.equals(c.getEsReprogramado()) || c.getCodigoEstudiante() == null) continue;
            String codigo = c.getCodigoEstudiante().trim();
            if (codigo.isBlank() || consolidado.containsKey(codigo)) continue;
            consolidado.put(codigo, com.xpertiflow.evaluaciones.api.dto.EstudianteRezagadoDto.builder()
                    .codigoEstudiante(codigo)
                    .nombreCompleto(c.getEstudianteNombreCompleto())
                    .origen("ORAL_REPROGRAMADO")
                    .letraVariante(c.getLetraVariante())
                    .fechaGeneracionRezagado(c.getFechaReprogramacion())
                    .generadoPor(c.getReprogramadoPor())
                    .fechaExamenReprogramado(c.getFechaExamenReprogramado())
                    .motivoReprogramacion(c.getMotivoReprogramacion())
                    .notaSobre60(c.getNotaSobre60())
                    .notaSobre100(c.getNotaSobre100())
                    .estadoCalificacion(c.getEstadoCalificacion())
                    .sincronizadoSea(Boolean.TRUE.equals(c.getSincronizadoSea()))
                    .cuadernilloPdfPath(null)
                    .build());
        }

        return consolidado.values().stream()
                .sorted(Comparator.comparing(e -> e.getNombreCompleto() == null ? "" : e.getNombreCompleto(), String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    private void completarOrigenBancoSegundaInstancia(
            RolExamenResponseDto dto,
            RolExamen rol,
            com.xpertiflow.evaluaciones.domain.entity.BancoPreguntas banco) {
        if (rol == null || rol.getTipoParcial() != TipoParcial.SEGUNDA_INSTANCIA) {
            return;
        }
        if (banco != null) {
            String nombreArchivo = banco.getNombreArchivoExcel();
            boolean heredado = nombreArchivo != null && nombreArchivo.startsWith("HEREDADO_FINAL_");
            dto.setOrigenBancoSegundaInstancia(heredado ? "FINAL_HEREDADO" : "NUEVO");
            dto.setPuedeAutoHeredarFinal(false);
            return;
        }
        Optional<RolExamen> rolFinalOpt = (rol.getSeaGroupId() != null && !rol.getSeaGroupId().isBlank())
                ? rolExamenRepository.findTopBySeaGroupIdAndTipoParcialAndEstadoFlujoNotOrderByVersionDesc(
                        rol.getSeaGroupId(), TipoParcial.FINAL, EstadoFlujo.SUSPENDIDO)
                : Optional.empty();
        if (rolFinalOpt.isEmpty()) {
            rolFinalOpt = rolExamenRepository
                    .findTopBySedeCodigoAndCarreraCodigoAndMateriaCodigoAndGrupoAndTipoParcialAndEstadoFlujoNotOrderByVersionDesc(
                            rol.getSedeCodigo(), rol.getCarreraCodigo(), rol.getMateriaCodigo(),
                            rol.getGrupo(), TipoParcial.FINAL, EstadoFlujo.SUSPENDIDO);
        }
        if (rolFinalOpt.isEmpty()) {
            return;
        }
        RolExamen rolFinal = rolFinalOpt.get();
        if (rolFinal.getModalidad() == ModalidadExamen.PRESENCIAL_SIN_CARTILLA) {
            return;
        }
        com.xpertiflow.evaluaciones.domain.entity.BancoPreguntas bancoFinal =
                bancoPreguntasRepository.findTopByRolExamenIdOrderByFechaAprobacionDesc(rolFinal.getId()).orElse(null);
        if (bancoFinal == null || bancoFinal.getTotalReactivos() == null || bancoFinal.getTotalReactivos() < 51) {
            return;
        }
        boolean finalVerificado = !verificacionPoliticaService.requiere(rolFinal)
                || verificacionExamenRepository.findByRolExamenId(rolFinal.getId())
                        .map(v -> "VERIFICADO".equalsIgnoreCase(v.getEstado()))
                        .orElse(false);
        if (finalVerificado) {
            dto.setOrigenBancoSegundaInstancia("FINAL_HEREDADO");
            dto.setPuedeAutoHeredarFinal(true);
        }
    }

    public String resolverNombreDocenteOficial(RolExamen rol) {
        if (rol == null) {
            return null;
        }
        GroupItemDto grupo = resolverGruposOficiales(List.of(rol)).get(rol.getId());
        return grupo != null && grupo.getTeacherName() != null && !grupo.getTeacherName().isBlank()
                ? grupo.getTeacherName().trim()
                : null;
    }

    /**
     * Identificador oficial del grupo en SEA. Se usa durante la generación
     * para que un groupId antiguo no termine consultando estudiantes de otro
     * grupo con el mismo código (por ejemplo, varios TA-01).
     */
    public String resolverGrupoOficial(RolExamen rol) {
        if (rol == null) {
            return null;
        }
        GroupItemDto grupo = resolverGruposOficiales(List.of(rol)).get(rol.getId());
        return grupo != null && grupo.getGroupId() != null && !grupo.getGroupId().isBlank()
                ? grupo.getGroupId()
                : null;
    }

    private RolExamenResponseDto mapearRol(RolExamen rol, GroupItemDto grupoOficial, boolean tieneBanco,
                                           boolean requiereVerificacion, VerificacionExamen verificacion) {
        RolExamenResponseDto dto = mapper.toResponseDto(rol);
        dto.setBancoPreguntasCargado(tieneBanco);
        dto.setRequiereVerificacion(requiereVerificacion);
        if (requiereVerificacion) {
            String estadoVerif = (verificacion != null && verificacion.getEstado() != null)
                    ? verificacion.getEstado()
                    : "PENDIENTE";
            dto.setEstadoVerificacion(estadoVerif);
            dto.setVerificadoPor(verificacion != null ? verificacion.getVerificadoPor() : null);
            dto.setFechaVerificacion(verificacion != null ? verificacion.getFechaVerificacion() : null);
            long devolucionesHistorial = historialVerificacionRepository.countByRolExamenId(rol.getId());
            long totalDevoluciones = devolucionesHistorial + ("DEVUELTO".equalsIgnoreCase(estadoVerif) ? 1 : 0);
            dto.setCantidadDevoluciones((int) totalDevoluciones);
        } else {
            dto.setEstadoVerificacion(null);
            dto.setVerificadoPor(null);
            dto.setFechaVerificacion(null);
            dto.setCantidadDevoluciones(0);
        }
        // Los campos locales del rol nunca son una fuente de presentación.
        dto.setDocenteNombre(null);
        dto.setDocenteCi(null);
        if (grupoOficial != null) {
            if (grupoOficial.getTeacherName() != null && !grupoOficial.getTeacherName().isBlank()) {
                dto.setDocenteNombre(grupoOficial.getTeacherName().trim());
            }
            if (grupoOficial.getTeacherIdentityNumber() != null
                    && !grupoOficial.getTeacherIdentityNumber().isBlank()) {
                dto.setDocenteCi(grupoOficial.getTeacherIdentityNumber().trim());
            }
        }
        if (rol.getEstadoFlujo() == EstadoFlujo.VALIDADO) {
            auditoriaRepository.findFirstByRolExamenIdAndAccionOrderByFechaEventoDesc(rol.getId(), "RESTABLECIMIENTO_A_VALIDADO")
                    .ifPresent(a -> {
                        dto.setFueRestablecido(true);
                        dto.setEstadoPrevioRestablecimiento(a.getEtapaOrigen());
                        dto.setMotivoRestablecimiento(extraerMotivo(a.getDetallesJson()));
                        dto.setFechaRestablecimiento(a.getFechaEvento());
                    });
        }
        return dto;
    }

    private GroupItemDto resolverGrupoOficialDesdeSea(RolExamen rol) {
        GroupItemDto grupo = resolverGruposOficiales(List.of(rol)).get(rol.getId());
        if (grupo == null || grupo.getTeacherName() == null || grupo.getTeacherName().isBlank()) {
            throw new RuntimeException("No se encontró un docente oficial en los servicios institucionales para la asignatura y grupo seleccionados");
        }
        return grupo;
    }

    private void aplicarDocenteOficial(RolExamen rol, GroupItemDto grupo) {
        if (grupo == null || grupo.getTeacherName() == null || grupo.getTeacherName().isBlank()) {
            throw new RuntimeException("El rol de examen debe tener un docente oficial proveniente de los servicios institucionales");
        }
        rol.setSeaGroupId(grupo.getGroupId());
        rol.setDocenteNombre(grupo.getTeacherName().trim());
        rol.setDocenteCi(grupo.getTeacherIdentityNumber());
    }

    private Map<String, GroupItemDto> resolverGruposOficiales(List<RolExamen> roles) {
        List<RolExamen> pendientes = roles.stream()
                .filter(rol -> rol != null)
                .toList();
        if (pendientes.isEmpty()) {
            return Map.of();
        }

        try {
            List<GroupItemDto> grupos = obtenerGruposSea();
            Map<String, GroupItemDto> resultado = new HashMap<>();
            for (RolExamen rol : pendientes) {
                GroupItemDto grupo = seleccionarGrupoOficial(rol, grupos);
                if (grupo == null) {
                    grupo = construirGrupoRespaldoDesdeRol(rol);
                }
                if (grupo != null && grupo.getTeacherName() != null && !grupo.getTeacherName().isBlank()) {
                    resultado.put(rol.getId(), grupo);
                }
            }
            return resultado;
        } catch (RuntimeException ex) {
            log.warn("No se pudo consultar grupos en SEA ({}); aplicando respaldo local para roles con seaGroupId.",
                    ex.getMessage());
            Map<String, GroupItemDto> respaldo = new HashMap<>();
            for (RolExamen rol : pendientes) {
                GroupItemDto grupo = construirGrupoRespaldoDesdeRol(rol);
                if (grupo != null) {
                    respaldo.put(rol.getId(), grupo);
                }
            }
            return respaldo;
        }
    }

    private GroupItemDto construirGrupoRespaldoDesdeRol(RolExamen rol) {
        if (rol == null
                || rol.getSeaGroupId() == null || rol.getSeaGroupId().isBlank()
                || rol.getDocenteNombre() == null || rol.getDocenteNombre().isBlank()) {
            return null;
        }
        GroupItemDto dto = new GroupItemDto();
        dto.setGroupId(rol.getSeaGroupId());
        dto.setSyllabusCourseId(rol.getSeaSyllabusCourseId());
        dto.setCode(rol.getGrupo());
        dto.setTeacherName(rol.getDocenteNombre());
        dto.setTeacherIdentityNumber(rol.getDocenteCi());
        return dto;
    }

    private GroupItemDto seleccionarGrupoOficial(RolExamen rol, List<GroupItemDto> grupos) {
        if (grupos == null || grupos.isEmpty()) {
            return null;
        }

        String syllabusCourseId = rol.getSeaSyllabusCourseId();
        List<GroupItemDto> candidatos = grupos.stream()
                .filter(grupo -> mismoTexto(grupo.getCode(), rol.getGrupo()))
                .filter(grupo -> syllabusCourseId == null || syllabusCourseId.isBlank()
                        || mismoTexto(grupo.getSyllabusCourseId(), syllabusCourseId))
                .toList();

        // Si el identificador guardado pertenece a una versión antigua del
        // catálogo, se vuelve a obtener la asignatura desde SEA antes de
        // escoger el grupo. Nunca se usa el docente local para completar ese
        // dato.
        if (candidatos.isEmpty() && syllabusCourseId != null && !syllabusCourseId.isBlank()) {
            String syllabusCourseIdActual = resolverSyllabusCourseIdDesdeCatalogo(rol);
            if (syllabusCourseIdActual != null && !syllabusCourseIdActual.isBlank()) {
                candidatos = grupos.stream()
                        .filter(grupo -> mismoTexto(grupo.getCode(), rol.getGrupo()))
                        .filter(grupo -> mismoTexto(grupo.getSyllabusCourseId(), syllabusCourseIdActual))
                        .toList();
            }
        }

        if (candidatos.isEmpty()) {
            return null;
        }

        // El groupId solo es confiable si también pertenece a la asignatura
        // oficial; así no se conserva accidentalmente el grupo de otra materia.
        GroupItemDto porId = candidatos.stream()
                .filter(grupo -> mismoTexto(grupo.getGroupId(), rol.getSeaGroupId()))
                .findFirst()
                .orElse(null);
        if (porId != null) {
            return porId;
        }

        // Si el rol local quedó con un groupId de otra asignatura, usamos
        // primero el groupId que ya esté asociado a otro parcial del mismo
        // curso y grupo. Esto mantiene consistente todo el rol de exámenes.
        List<RolExamen> rolesRelacionados = rolExamenRepository.findByMateriaCodigoAndGrupo(
                rol.getMateriaCodigo(), rol.getGrupo());
        for (RolExamen relacionado : rolesRelacionados) {
            GroupItemDto porReferenciaLocal = candidatos.stream()
                    .filter(grupo -> mismoTexto(grupo.getGroupId(), relacionado.getSeaGroupId()))
                    .findFirst()
                    .orElse(null);
            if (porReferenciaLocal != null) {
                return porReferenciaLocal;
            }
        }

        // Como último criterio, relacionamos el horario/campus del rol con la
        // programación académica de SEA. Nunca se usa el nombre local para
        // decidir entre docentes, porque puede estar desactualizado.
        return candidatos.stream()
                .max(Comparator.comparingInt(grupo -> puntajeCompatibilidad(rol, grupo)))
                .orElse(null);
    }

    /**
     * Los roles antiguos pueden no tener guardado el syllabusCourseId. En
     * ese caso se recupera desde el catálogo SEA usando el código oficial de
     * la asignatura antes de buscar el grupo. Así no se consulta la nómina
     * con un groupId local antiguo o de otra materia.
     */
    private String resolverSyllabusCourseIdDesdeCatalogo(RolExamen rol) {
        if (rol.getMateriaCodigo() == null || rol.getMateriaCodigo().isBlank()) {
            return null;
        }
        try {
            String careerId = unitepcGatewayClient.resolveCareerId(rol.getSedeCodigo(), rol.getCarreraCodigo());
            if (careerId == null) return null;
            List<CourseDto> cursos = unitepcGatewayClient.getCourses(rol.getSedeCodigo(), careerId);
            return cursos == null ? null : cursos.stream()
                    .filter(curso -> mismoTexto(curso.getCourseCode(), rol.getMateriaCodigo()))
                    .map(CourseDto::getSyllabusCourseId)
                    .filter(id -> id != null && !id.isBlank())
                    .findFirst()
                    .orElse(null);
        } catch (RuntimeException ignored) {
            return null;
        }
    }

    private int puntajeCompatibilidad(RolExamen rol, GroupItemDto grupo) {
        if (grupo.getSchedules() == null || grupo.getSchedules().isEmpty()) {
            return 0;
        }
        return grupo.getSchedules().stream().mapToInt(horario -> {
            int puntaje = 0;
            if (mismoTexto(horario.getCampus(), rol.getCampus())) {
                puntaje += 4;
            }
            if (mismoTexto(horario.getClassroom(), rol.getAula())) {
                puntaje += 3;
            }
            String horarioRol = rol.getHorario() == null ? "" : rol.getHorario().replace(" ", "");
            String horarioSea = (horario.getStartTime() == null ? "" : horario.getStartTime())
                    + "-" + (horario.getEndTime() == null ? "" : horario.getEndTime());
            if (!horarioRol.isBlank() && horarioRol.equalsIgnoreCase(horarioSea)) {
                puntaje += 5;
            }
            return puntaje;
        }).max().orElse(0);
    }

    private List<GroupItemDto> obtenerGruposSea() {
        long ahora = System.currentTimeMillis();
        if (ahora - gruposSeaCacheAt < CACHE_GRUPOS_SEA_MILLIS) {
            return gruposSeaCache;
        }
        synchronized (this) {
            ahora = System.currentTimeMillis();
            if (ahora - gruposSeaCacheAt < CACHE_GRUPOS_SEA_MILLIS) {
                return gruposSeaCache;
            }
            List<GroupItemDto> grupos = unitepcGatewayClient.getGroups("2-2026", null, null, null);
            gruposSeaCache = grupos == null ? List.of() : List.copyOf(grupos);
            gruposSeaCacheAt = ahora;
            return gruposSeaCache;
        }
    }

    private boolean mismoTexto(String primero, String segundo) {
        return primero != null && segundo != null && primero.trim().equalsIgnoreCase(segundo.trim());
    }

    private int siguienteVersion(RolExamenRequestDto dto) {
        Optional<RolExamen> ultimo = Optional.empty();
        if (dto.getSeaGroupId() != null && !dto.getSeaGroupId().isBlank()) {
            ultimo = rolExamenRepository.findTopBySeaGroupIdAndTipoParcialAndEstadoFlujoNotOrderByVersionDesc(
                    dto.getSeaGroupId(), dto.getTipoParcial(), EstadoFlujo.SUSPENDIDO);
        }
        if (ultimo.isEmpty()) {
            ultimo = rolExamenRepository.findTopByMateriaCodigoAndGrupoAndTipoParcialAndEstadoFlujoNotOrderByVersionDesc(
                    dto.getMateriaCodigo(), dto.getGrupo(), dto.getTipoParcial(), EstadoFlujo.SUSPENDIDO);
        }
        return ultimo.map(rol -> rol.getVersion() == null ? 1 : rol.getVersion() + 1).orElse(1);
    }

    private Optional<RolExamen> buscarProgramacionVigente(RolExamenRequestDto dto) {
        if (dto.getSeaGroupId() != null && !dto.getSeaGroupId().isBlank()
                ) {
            Optional<RolExamen> porSea = rolExamenRepository
                    .findTopBySeaGroupIdAndTipoParcialAndEstadoFlujoNotOrderByVersionDesc(
                            dto.getSeaGroupId(), dto.getTipoParcial(), EstadoFlujo.SUSPENDIDO);
            if (porSea.isPresent()) {
                return porSea;
            }
        }
        return rolExamenRepository
                .findTopBySedeCodigoAndCarreraCodigoAndMateriaCodigoAndGrupoAndTipoParcialAndEstadoFlujoNotOrderByVersionDesc(
                        dto.getSedeCodigo(), dto.getCarreraCodigo(),
                        dto.getMateriaCodigo(), dto.getGrupo(), dto.getTipoParcial(), EstadoFlujo.SUSPENDIDO);
    }

    private String construirId(RolExamenRequestDto dto, int version) {
        String tipoCodigo = switch (dto.getTipoParcial()) {
            case PRIMER_PARCIAL -> "1P";
            case SEGUNDO_PARCIAL -> "2P";
            case FINAL -> "FIN";
            case SEGUNDA_INSTANCIA -> "2I";
        };
        String grupo = dto.getSeaGroupId() != null && !dto.getSeaGroupId().isBlank()
                ? dto.getSeaGroupId() : dto.getGrupo();
        String base = "ROL-" + grupo + "-" + tipoCodigo + "-" + dto.getFecha();
        return version <= 1 ? base : base + "-V" + version;
    }

    @Transactional
    public void eliminar(String id) {
        eliminar(id, null);
    }

    @Transactional
    public void eliminar(String id, Authentication authentication) {
        RolExamen rol = rolExamenRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + id));


        if (rol.getEstadoFlujo() != EstadoFlujo.PROGRAMADO && rol.getEstadoFlujo() != EstadoFlujo.VALIDADO) {
            throw new RuntimeException("Solo se puede eliminar un rol de examen en estado PROGRAMADO o VALIDADO");
        }

        politicaTiempoEvaluacionesService.exigirEliminacionPermitida(rol, authentication);

        rolExamenRepository.delete(rol);
    }

    @Transactional
    public ReprogramarRangoResponseDto reprogramarRangoParaCarrera(ReprogramarRangoRequestDto dto,
                                                                   Authentication authentication) {
        if (!politicaTiempoEvaluacionesService.esAdministrador(authentication)) {
            throw new org.springframework.security.access.AccessDeniedException(
                    "Solo el administrador del sistema puede reprogramar masivamente exámenes.");
        }

        if (dto.getFechaHastaOrigen().isBefore(dto.getFechaDesdeOrigen())) {
            throw new IllegalArgumentException("La fecha origen 'hasta' no puede ser anterior a la fecha origen 'desde'.");
        }

        List<RolExamen> roles;
        boolean todasCarreras = dto.getCarreraCodigo() == null
                || dto.getCarreraCodigo().isBlank()
                || "__TODAS_LAS_CARRERAS__".equalsIgnoreCase(dto.getCarreraCodigo().trim());
        if (todasCarreras) {
            roles = rolExamenRepository.findBySedeCodigo(dto.getSedeCodigo());
        } else {
            roles = rolExamenRepository.findBySedeCodigoAndCarreraCodigo(
                    dto.getSedeCodigo(), dto.getCarreraCodigo().trim());
        }

        List<RolExamen> rolesEnRango = roles.stream()
                .filter(r -> r.getFecha() != null)
                .filter(r -> !r.getFecha().isBefore(dto.getFechaDesdeOrigen()) && !r.getFecha().isAfter(dto.getFechaHastaOrigen()))
                .filter(r -> r.getEstadoFlujo() != EstadoFlujo.CALIFICADO
                        && r.getEstadoFlujo() != EstadoFlujo.CONFIRMADO
                        && r.getEstadoFlujo() != EstadoFlujo.SUSPENDIDO)
                .toList();

        if (rolesEnRango.isEmpty()) {
            return ReprogramarRangoResponseDto.builder()
                    .totalReprogramados(0)
                    .mensaje("No se encontraron exámenes activos en el rango de fechas seleccionado para la carrera.")
                    .examenesActualizados(List.of())
                    .build();
        }

        String motivoBase = dto.getMotivo() != null && !dto.getMotivo().isBlank()
                ? dto.getMotivo().trim()
                : "Reprogramación masiva administrativa por suspensión";

        List<RolExamen> guardados = new ArrayList<>();
        for (RolExamen rol : rolesEnRango) {
            LocalDate fechaOriginal = rol.getFecha();
            long diasOffset = java.time.temporal.ChronoUnit.DAYS.between(dto.getFechaDesdeOrigen(), fechaOriginal);
            LocalDate nuevaFecha = dto.getFechaNuevaInicio().plusDays(diasOffset);

            rol.setFecha(nuevaFecha);
            rol.setDia(nombreDiaSemana(nuevaFecha));
            rol.setFechaDisplay(formatearFecha(nuevaFecha));
            rol.setActualizadoEn(LocalDateTime.now());
            RolExamen guardado = rolExamenRepository.save(rol);
            guardados.add(guardado);

            String motivoDetallado = motivoBase + " | Traslado de fecha: " + fechaOriginal + " -> " + nuevaFecha
                    + " (Estado: " + rol.getEstadoFlujo() + ")";
            registrarAuditoria(guardado, rol.getEstadoFlujo(), rol.getEstadoFlujo(),
                    "REPROGRAMACION_MASIVA_ADMINISTRADOR", actor(authentication, null), "127.0.0.1", motivoDetallado);
        }

        List<RolExamenResponseDto> dtosActualizados = mapearRolesConDocenteOficial(guardados);

        return ReprogramarRangoResponseDto.builder()
                .totalReprogramados(guardados.size())
                .mensaje("Se reprogramaron " + guardados.size() + " exámenes exitosamente.")
                .examenesActualizados(dtosActualizados)
                .build();
    }

    @Transactional
    public void eliminarProgramados(List<String> ids) {
        if (ids == null || ids.isEmpty()) {
            return;
        }

        List<RolExamen> roles = ids.stream()
                .distinct()
                .map(id -> rolExamenRepository.findById(id)
                        .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + id)))
                .toList();

        roles.forEach(rol -> {
            if (rol.getEstadoFlujo() != EstadoFlujo.PROGRAMADO) {
                throw new RuntimeException("Solo se pueden vaciar roles de examen en estado PROGRAMADO");
            }
        });

        roles.forEach(rolExamenRepository::delete);
    }

    @Transactional
    public RolExamen validarPorBanco(String id, String hash, String usuario) {
        RolExamen rol = rolExamenRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + id));

        EstadoFlujo origen = rol.getEstadoFlujo();

        if (origen != EstadoFlujo.PROGRAMADO && origen != EstadoFlujo.VALIDADO) {
            throw new RuntimeException("No se puede cargar un banco para un rol de examen en estado " + origen.getValor()
                    + ". Restablezca el rol de examen a VALIDADO antes de reemplazar el banco de preguntas.");
        }

        rol.setEstadoFlujo(EstadoFlujo.VALIDADO);
        rol.setFechaValidacion(LocalDateTime.now());
        rol.setHashEncriptacion(hash);
        RolExamen guardado = rolExamenRepository.save(rol);

        registrarAuditoria(guardado, origen, EstadoFlujo.VALIDADO,
                origen == EstadoFlujo.PROGRAMADO
                        ? "VALIDACION_BANCO_PREGUNTAS"
                        : "REVALIDACION_BANCO_PREGUNTAS",
                usuarioValido(usuario),
                "127.0.0.1");
        return guardado;
    }

    @Transactional
    public RolExamen validarPorDocumentoSinCartilla(String id, String hash, String usuario) {
        RolExamen rol = rolExamenRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + id));

        if (rol.getModalidad() != ModalidadExamen.PRESENCIAL_SIN_CARTILLA) {
            throw new IllegalStateException("La carga de un documento .doc solo corresponde a exámenes sin cartilla.");
        }
        EstadoFlujo origen = rol.getEstadoFlujo();
        if (origen != EstadoFlujo.PROGRAMADO && origen != EstadoFlujo.VALIDADO) {
            throw new IllegalStateException("El documento solo se puede cargar cuando el rol de examen está PROGRAMADO o VALIDADO.");
        }
        rol.setEstadoFlujo(EstadoFlujo.VALIDADO);
        rol.setFechaValidacion(LocalDateTime.now());
        rol.setHashEncriptacion(hash);
        RolExamen guardado = rolExamenRepository.save(rol);
        registrarAuditoria(guardado, origen, EstadoFlujo.VALIDADO,
                origen == EstadoFlujo.PROGRAMADO ? "VALIDACION_EXAMEN_SIN_CARTILLA" : "REEMPLAZO_EXAMEN_SIN_CARTILLA",
                usuarioValido(usuario), "127.0.0.1");
        return guardado;
    }

    @Transactional
    public RolExamen revertirPorEliminacionBanco(String id, String usuario) {
        RolExamen rol = rolExamenRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + id));

        EstadoFlujo origen = rol.getEstadoFlujo();
        if (origen != EstadoFlujo.PROGRAMADO && origen != EstadoFlujo.VALIDADO) {
            throw new RuntimeException("El banco solo se puede eliminar cuando el rol de examen está PROGRAMADO o VALIDADO; estado actual: " + origen.getValor());
        }

        if (origen == EstadoFlujo.VALIDADO) {
            rol.setEstadoFlujo(EstadoFlujo.PROGRAMADO);
            rol.setHashEncriptacion(null);
            rol.setFechaValidacion(null);
        }
        RolExamen guardado = rolExamenRepository.save(rol);
        registrarAuditoria(guardado, origen, EstadoFlujo.PROGRAMADO,
                "ELIMINACION_BANCO_PREGUNTAS",
                usuarioValido(usuario),
                "127.0.0.1");
        return guardado;
    }

    @Transactional
    public RolExamen revertirPorEliminacionDocumentoSinCartilla(String id, String usuario) {
        RolExamen rol = rolExamenRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + id));

        EstadoFlujo origen = rol.getEstadoFlujo();
        if (origen != EstadoFlujo.PROGRAMADO && origen != EstadoFlujo.VALIDADO) {
            throw new IllegalStateException(
                    "El documento sin cartilla solo se puede eliminar antes de GENERADO; estado actual: "
                            + origen.getValor());
        }

        if (origen == EstadoFlujo.VALIDADO) {
            rol.setEstadoFlujo(EstadoFlujo.PROGRAMADO);
            rol.setHashEncriptacion(null);
            rol.setFechaValidacion(null);
        }
        RolExamen guardado = rolExamenRepository.save(rol);
        registrarAuditoria(guardado, origen, EstadoFlujo.PROGRAMADO,
                "ELIMINACION_EXAMEN_SIN_CARTILLA",
                usuarioValido(usuario),
                "127.0.0.1");
        return guardado;
    }

    @Transactional
    public RolExamenResponseDto transicionarEstado(String id, TransicionEstadoRequestDto dto) {
        return transicionarEstado(id, dto, null);
    }

    @Transactional
    public RolExamenResponseDto transicionarEstado(String id, TransicionEstadoRequestDto dto,
                                                    Authentication authentication) {
        RolExamen rol = rolExamenRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + id));


        EstadoFlujo origen = rol.getEstadoFlujo();
        EstadoFlujo destino = dto.getNuevoEstado();

        if (destino == EstadoFlujo.VALIDADO) {
            throw new IllegalStateException(
                    "El estado VALIDADO se asigna automáticamente cuando el docente carga y se valida el banco de preguntas.");
        }

        if (destino == EstadoFlujo.SUSPENDIDO && origen == EstadoFlujo.SUSPENDIDO) {
            throw new RuntimeException("El rol de examen ya está suspendido");
        }

        boolean transicionVirtualFinal = rol.getModalidad() == ModalidadExamen.VIRTUAL
                && (origen == EstadoFlujo.VALIDADO || origen == EstadoFlujo.GENERADO)
                && destino == EstadoFlujo.CALIFICADO;
        boolean transicionSinCartillaAImpreso = rol.getModalidad() == ModalidadExamen.PRESENCIAL_SIN_CARTILLA
                && origen == EstadoFlujo.VALIDADO
                && destino == EstadoFlujo.IMPRESO;
        boolean transicionSinCartillaACalificado = rol.getModalidad() == ModalidadExamen.PRESENCIAL_SIN_CARTILLA
                && (origen == EstadoFlujo.IMPRESO || origen == EstadoFlujo.ENTREGADO || origen == EstadoFlujo.DEVUELTO || origen == EstadoFlujo.PENDIENTE_NOTAS)
                && destino == EstadoFlujo.CALIFICADO;
        Set<EstadoFlujo> permitidos = TRANSICIONES_VALIDAS.getOrDefault(origen, Set.of());
        if (rol.getModalidad() == ModalidadExamen.PRESENCIAL_SIN_CARTILLA && destino == EstadoFlujo.GENERADO) {
            throw new RuntimeException("Los exámenes sin cartilla no requieren generación de variantes ni PDF.");
        }
        if (destino == EstadoFlujo.GENERADO) {
            verificacionPoliticaService.exigirVerificado(rol);
        }
        if (destino == EstadoFlujo.ENTREGADO) {
            politicaTiempoEvaluacionesService.exigirEntregaHabilitada(rol, authentication);
        }
        if (destino == EstadoFlujo.DEVUELTO) {
            politicaTiempoEvaluacionesService.exigirDevolucionHabilitada(rol, authentication);
        }
        if (!transicionVirtualFinal && !transicionSinCartillaAImpreso && !transicionSinCartillaACalificado && !permitidos.contains(destino)) {
            throw new RuntimeException(
                    String.format("Transición no permitida de %s a %s", origen, destino));
        }

        validarRequisitosCartillaParaEntrega(rol, origen, destino);
        validarDocumentoSinCartillaParaImprimir(rol, origen, destino);

        if (destino == EstadoFlujo.VALIDADO) {
            rol.setFechaValidacion(LocalDateTime.now());
        } else if (destino == EstadoFlujo.GENERADO) {
            rol.setFechaGeneracion(LocalDateTime.now());
        } else if (destino == EstadoFlujo.ENTREGADO) {
            if (dto.getSnapshotEntregaEstudiantesJson() != null && !dto.getSnapshotEntregaEstudiantesJson().isBlank()) {
                rol.setSnapshotEntregaEstudiantesJson(dto.getSnapshotEntregaEstudiantesJson());
            } else if (rol.getSnapshotEntregaEstudiantesJson() == null || rol.getSnapshotEntregaEstudiantesJson().isBlank()) {
                guardarSnapshotEntregaAutomatico(rol);
            }
        }

        rol.setEstadoFlujo(destino);
        RolExamen guardado = rolExamenRepository.save(rol);

        String accion = destino == EstadoFlujo.SUSPENDIDO
                ? "SUSPENSION_ROL_EXAMEN: " + dto.getMotivo()
                : "TRANSICION_ESTADO";

        String usuarioAuditoria = actor(authentication, dto.getUsuario());
        String ipAuditoria = dto.getIpOrigen() != null ? dto.getIpOrigen() : "127.0.0.1";

        registrarAuditoria(guardado, origen, destino, accion,
                usuarioAuditoria, ipAuditoria);

        // En un examen con cartilla, la devolución entrega las cartillas al
        // personal de Evaluaciones para su lectura OMR. La devolución se
        // conserva en la bitácora, pero el estado operativo debe quedar
        // inmediatamente en espera de calificación, sin exigir un segundo
        // clic manual.
        if (destino == EstadoFlujo.DEVUELTO
                && rol.getModalidad() == ModalidadExamen.PRESENCIAL_CARTILLA) {
            rol.setEstadoFlujo(EstadoFlujo.PENDIENTE_NOTAS);
            guardado = rolExamenRepository.save(rol);
            registrarAuditoria(guardado, EstadoFlujo.DEVUELTO, EstadoFlujo.PENDIENTE_NOTAS,
                    "INICIO_CALIFICACION_OMR",
                    usuarioAuditoria,
                    ipAuditoria);
        }

        return mapper.toResponseDto(guardado);
    }

    @Transactional
    public RolExamenResponseDto cambiarModalidad(String id, ModalidadExamen modalidad,
                                                   Authentication authentication) {
        RolExamen rol = rolExamenRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + id));

        if (authentication != null) {
            accesoAcademicoService.exigirAccesoRol(id, authentication);
        }
        if (rol.getEstadoFlujo() != EstadoFlujo.PROGRAMADO && rol.getEstadoFlujo() != EstadoFlujo.VALIDADO) {
            throw new RuntimeException("Solo se puede cambiar el tipo de examen en estado PROGRAMADO o VALIDADO");
        }
        if (modalidad == null) {
            throw new RuntimeException("El tipo de examen es obligatorio");
        }
        if (rol.getModalidad() == modalidad) {
            return mapper.toResponseDto(rol);
        }

        ModalidadExamen anterior = rol.getModalidad();
        rol.setModalidad(modalidad);
        rol.setConCartilla(modalidad == ModalidadExamen.PRESENCIAL_CARTILLA);
        RolExamen guardado = rolExamenRepository.save(rol);
        registrarAuditoria(guardado, guardado.getEstadoFlujo(), guardado.getEstadoFlujo(),
                "CAMBIO_MODALIDAD: " + anterior.getValor() + " -> " + modalidad.getValor(),
                authentication != null ? usuarioValido(authentication.getName()) : "Sistema",
                "127.0.0.1");
        return mapper.toResponseDto(guardado);
    }

    private void validarRequisitosCartillaParaEntrega(RolExamen rol, EstadoFlujo origen, EstadoFlujo destino) {
        if (rol.getModalidad() != ModalidadExamen.PRESENCIAL_CARTILLA
                || origen != EstadoFlujo.IMPRESO
                || destino != EstadoFlujo.ENTREGADO) {
            return;
        }

        boolean marcasConfirmadas = auditoriaRepository
                .findFirstByRolExamenIdAndAccionOrderByFechaEventoDesc(rol.getId(), ACCION_IMPRESION_MARCAS)
                .isPresent();
        boolean listaConfirmada = auditoriaRepository
                .findFirstByRolExamenIdAndAccionOrderByFechaEventoDesc(rol.getId(), ACCION_IMPRESION_LISTA)
                .isPresent();

        if (marcasConfirmadas && listaConfirmada) {
            return;
        }

        String pendientes = java.util.stream.Stream.of(
                        !marcasConfirmadas ? "marcas OMR" : null,
                        !listaConfirmada ? "lista de estudiantes" : null)
                .filter(java.util.Objects::nonNull)
                .collect(Collectors.joining(" y "));
        throw new IllegalStateException(
                "No se puede pasar a Entregado. Primero confirme la impresión de las " + pendientes + ".");
    }

    private void validarDocumentoSinCartillaParaImprimir(RolExamen rol, EstadoFlujo origen, EstadoFlujo destino) {
        if (rol.getModalidad() != ModalidadExamen.PRESENCIAL_SIN_CARTILLA
                || origen != EstadoFlujo.VALIDADO
                || destino != EstadoFlujo.IMPRESO) {
            return;
        }

        boolean documentoCargado = documentoSinCartillaRepository.findByRolExamenId(rol.getId()).isPresent();
        if (!documentoCargado) {
            throw new IllegalStateException(
                    "No se puede pasar a Impreso. Primero cargue el archivo del examen sin cartilla.");
        }
    }

    @Transactional
    public RolExamenResponseDto restablecerAValidado(String id, RestablecerRolRequestDto dto) {
        return restablecerAValidado(id, dto, null);
    }

    @Transactional
    public RolExamenResponseDto restablecerAValidado(String id, RestablecerRolRequestDto dto,
                                                     Authentication authentication) {
        RolExamen rol = rolExamenRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + id));


        EstadoFlujo origen = rol.getEstadoFlujo();
        if (!ESTADOS_POSTERIORES_A_VALIDADO.contains(origen)) {
            throw new RuntimeException(
                    "Solo se puede restablecer un rol de examen cuyo estado sea posterior a VALIDADO; estado actual: "
                            + origen.getValor());
        }
        if (dto == null || dto.getMotivo() == null || dto.getMotivo().isBlank()) {
            throw new RuntimeException("El motivo del restablecimiento es obligatorio");
        }

        rol.setEstadoFlujo(EstadoFlujo.VALIDADO);
        if (rol.getModalidad() == ModalidadExamen.VIRTUAL) {
            if (salaVirtualRepository != null) {
                List<SalaExamenVirtual> salas = salaVirtualRepository.findByRolExamenIdOrderByCreadoEnDesc(rol.getId());
                if (!salas.isEmpty()) {
                    salaVirtualRepository.deleteAll(salas);
                }
            }
            if (mapeoRepository != null) {
                mapeoRepository.deleteByRolExamenId(rol.getId());
            }
            if (varianteRepository != null) {
                varianteRepository.deleteByRolExamenId(rol.getId());
            }
            rol.setVariantesGeneradasCount(0);
        }
        RolExamen guardado = rolExamenRepository.save(rol);
        registrarAuditoria(guardado, origen, EstadoFlujo.VALIDADO,
                "RESTABLECIMIENTO_A_VALIDADO",
                actor(authentication, dto.getUsuario()),
                dto.getIpOrigen() != null && !dto.getIpOrigen().isBlank() ? dto.getIpOrigen() : "127.0.0.1",
                dto.getMotivo());

        return mapearRolConDocenteOficial(guardado);
    }

    @Transactional
    public RolExamenResponseDto restaurarEstadoPrevio(String id, RestaurarRolRequestDto dto) {
        return restaurarEstadoPrevio(id, dto, null);
    }

    @Transactional
    public RolExamenResponseDto restaurarEstadoPrevio(String id, RestaurarRolRequestDto dto,
                                                     Authentication authentication) {
        RolExamen rol = rolExamenRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + id));


        if (rol.getEstadoFlujo() != EstadoFlujo.VALIDADO) {
            throw new RuntimeException(
                    "Solo se puede restaurar un rol de examen actualmente en VALIDADO; estado actual: "
                            + rol.getEstadoFlujo().getValor());
        }

        Optional<AuditoriaEvaluacion> ultimoRestablecimiento = auditoriaRepository
                .findFirstByRolExamenIdAndAccionOrderByFechaEventoDesc(rol.getId(), "RESTABLECIMIENTO_A_VALIDADO");

        EstadoFlujo destino = null;
        if (dto != null && dto.getEstadoDestino() != null) {
            destino = dto.getEstadoDestino();
        } else if (ultimoRestablecimiento.isPresent() && ultimoRestablecimiento.get().getEtapaOrigen() != null) {
            try {
                destino = EstadoFlujo.fromValor(ultimoRestablecimiento.get().getEtapaOrigen());
            } catch (Exception ignored) {
                destino = null;
            }
        }

        if (destino == null || destino == EstadoFlujo.VALIDADO || destino == EstadoFlujo.PROGRAMADO) {
            if (rol.getVariantesGeneradasCount() != null && rol.getVariantesGeneradasCount() > 0) {
                destino = EstadoFlujo.ENTREGADO;
            } else {
                throw new RuntimeException("No se encontró un estado previo válido para restaurar.");
            }
        }

        String motivo = (dto != null && dto.getMotivo() != null && !dto.getMotivo().isBlank())
                ? dto.getMotivo()
                : "Restauración de estado previa (" + rol.getEstadoFlujo().getValor() + " -> " + destino.getValor() + ")";

        EstadoFlujo origen = rol.getEstadoFlujo();
        rol.setEstadoFlujo(destino);
        RolExamen guardado = rolExamenRepository.save(rol);

        registrarAuditoria(guardado, origen, destino,
                "RESTAURACION_ESTADO_PREVIO",
                actor(authentication, dto != null ? dto.getUsuario() : null),
                dto != null && dto.getIpOrigen() != null && !dto.getIpOrigen().isBlank() ? dto.getIpOrigen() : "127.0.0.1",
                motivo);

        return mapearRolConDocenteOficial(guardado);
    }

    @Transactional(readOnly = true)
    public List<AuditoriaResponseDto> listarAuditoria(String rolExamenId) {
        return auditoriaRepository.findByRolExamenIdOrderByFechaEventoDesc(rolExamenId).stream()
                .map(a -> AuditoriaResponseDto.builder()
                        .id(a.getId())
                        .rolExamenId(a.getRolExamen().getId())
                        .etapaOrigen(a.getEtapaOrigen())
                        .etapaDestino(a.getEtapaDestino())
                        .accion(a.getAccion())
                        .usuario(a.getUsuario())
                        .ipOrigen(a.getIpOrigen())
                        .detallesJson(a.getDetallesJson())
                        .fechaEvento(a.getFechaEvento())
                        .build())
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<AuditoriaResponseDto> listarAuditoria(String rolExamenId, Authentication authentication) {
        if (authentication != null) {
            accesoAcademicoService.exigirAccesoRol(rolExamenId, authentication);
        }
        return listarAuditoria(rolExamenId);
    }

    private void registrarAuditoria(RolExamen rol, EstadoFlujo origen, EstadoFlujo destino,
                                    String accion, String usuario, String ip) {
        registrarAuditoria(rol, origen, destino, accion, usuario, ip, null);
    }

    private void registrarAuditoria(RolExamen rol, EstadoFlujo origen, EstadoFlujo destino,
                                    String accion, String usuario, String ip, String motivo) {
        AuditoriaEvaluacion audit = AuditoriaEvaluacion.builder()
                .rolExamen(rol)
                .etapaOrigen(origen != null ? origen.getValor() : "-")
                .etapaDestino(destino.getValor())
                .accion(accion)
                .usuario(usuario)
                .ipOrigen(ip)
                .detallesJson(motivo == null ? null : "{\"motivo\":\"" + escaparJson(motivo) + "\"}")
                .build();
        auditoriaRepository.save(audit);
    }

    private String escaparJson(String valor) {
        return valor.replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\r", "\\r")
                .replace("\n", "\\n");
    }

    private String extraerMotivo(String detallesJson) {
        if (detallesJson == null || detallesJson.isBlank()) {
            return null;
        }
        try {
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"motivo\"\\s*:\\s*\"(.*?)(?<!\\\\)\"")
                    .matcher(detallesJson);
            if (m.find()) {
                return m.group(1).replace("\\\"", "\"").replace("\\\\", "\\");
            }
        } catch (Exception ignored) {
        }
        return detallesJson;
    }

    private String usuarioValido(String usuario) {
        return usuario == null || usuario.isBlank() ? "SISTEMA" : usuario.trim();
    }

    private String actor(Authentication authentication, String fallback) {
        return authentication != null
                ? usuarioValido(authentication.getName())
                : usuarioValido(fallback);
    }

    private String formatearFecha(LocalDateTime fecha) {
        return String.format("%02d/%02d/%d", fecha.getDayOfMonth(), fecha.getMonthValue(), fecha.getYear());
    }

    private String formatearFecha(java.time.LocalDate fecha) {
        return String.format("%02d/%02d/%d", fecha.getDayOfMonth(), fecha.getMonthValue(), fecha.getYear());
    }

    private String nombreDiaSemana(java.time.LocalDate fecha) {
        if (fecha == null) return null;
        return switch (fecha.getDayOfWeek()) {
            case MONDAY -> "Lunes";
            case TUESDAY -> "Martes";
            case WEDNESDAY -> "Miércoles";
            case THURSDAY -> "Jueves";
            case FRIDAY -> "Viernes";
            case SATURDAY -> "Sábado";
            case SUNDAY -> "Domingo";
        };
    }

    @Transactional
    public void guardarSnapshotEntrega(String id, String snapshotJson) {
        RolExamen rol = rolExamenRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + id));

        rol.setSnapshotEntregaEstudiantesJson(snapshotJson);
        rolExamenRepository.save(rol);
    }

    @Transactional
    public void guardarConciliacionDevolucion(String id, String conciliacionJson) {
        RolExamen rol = rolExamenRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + id));

        rol.setConciliacionDevolucionJson(conciliacionJson);
        rolExamenRepository.save(rol);
    }

    public int resolverCuotaHabilitacion(RolExamen rol) {
        if (configuracionEvaluacionesService == null || rol == null) return 0;
        try {
            ConfiguracionEvaluacionesDto cfg = configuracionEvaluacionesService.obtener();
            if (cfg == null || Boolean.FALSE.equals(cfg.getValidarHabilitacionAlumnos()) || cfg.getEstructuraPreguntas() == null) return 0;
            String clave = rol.getTipoParcial() == null ? "1P" : rol.getTipoParcial().name();
            if (clave.contains("FINAL")) clave = "FINAL";
            else if (clave.contains("SEGUNDA") || clave.contains("2DA")) clave = "2DA_INSTANCIA";
            else if (clave.contains("SEGUNDO") || clave.contains("2P")) clave = "2P";
            else clave = "1P";
            ConfiguracionParcialDto parcialDto = cfg.getEstructuraPreguntas().get(clave);
            return (parcialDto != null && parcialDto.getCuotaHabilitacion() != null) ? parcialDto.getCuotaHabilitacion() : 0;
        } catch (Exception e) {
            log.warn("Error resolviendo cuota de habilitación para el rol {}: {}", rol.getId(), e.getMessage());
            return 0;
        }
    }

    private void guardarSnapshotEntregaAutomatico(RolExamen rol) {
        try {
            int cuotaRequerida = resolverCuotaHabilitacion(rol);
            String groupId = resolverGrupoOficial(rol);
            if (groupId == null || groupId.isBlank()) return;
            List<StudentItemDto> estudiantes = unitepcGatewayClient.getStudentsByGroup(groupId);
            if (estudiantes == null || estudiantes.isEmpty()) return;

            java.time.LocalDate fechaExamen = rol.getFecha();
            List<Map<String, Object>> snapshot = new ArrayList<>();
            for (StudentItemDto est : estudiantes) {
                int paid = est.getPaidInstallments() != null ? est.getPaidInstallments() : 0;
                boolean autVigente = est.tieneAutorizacionFinancieraVigente(fechaExamen);
                boolean habilitado = est.estaHabilitadoParaCuota(cuotaRequerida, fechaExamen);
                Map<String, Object> item = new HashMap<>();
                item.put("studentCode", est.getStudentCode());
                item.put("fullName", est.getFullName());
                item.put("paidInstallments", paid);
                item.put("totalInstallments", est.getTotalInstallments() != null ? est.getTotalInstallments() : 5);
                item.put("habilitado", habilitado);
                item.put("autorizacionFinanciera", autVigente);
                snapshot.add(item);
            }
            Map<String, Object> payload = new HashMap<>();
            payload.put("fechaEntrega", LocalDateTime.now().toString());
            payload.put("cuotaRequerida", cuotaRequerida);
            payload.put("estudiantes", snapshot);
            rol.setSnapshotEntregaEstudiantesJson(objectMapper.writeValueAsString(payload));
        } catch (Exception e) {
            log.warn("No se pudo generar snapshot automático de entrega para el rol {}: {}", rol.getId(), e.getMessage());
        }
    }

    @Transactional(readOnly = true)
    public ConciliacionEntregaResponseDto verificarRegularizaciones(String rolExamenId) {
        return verificarRegularizaciones(rolExamenId, false);
    }

    @Transactional(readOnly = true)
    public ConciliacionEntregaResponseDto verificarRegularizaciones(String rolExamenId, boolean simular) {
        RolExamen rol = rolExamenRepository.findById(rolExamenId)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + rolExamenId));

        int cuotaRequerida = resolverCuotaHabilitacion(rol);
        String groupId = resolverGrupoOficial(rol);
        List<StudentItemDto> estudiantesActuales = (groupId != null && !groupId.isBlank())
                ? unitepcGatewayClient.getStudentsByGroup(groupId)
                : List.of();

        if (estudiantesActuales == null) {
            estudiantesActuales = List.of();
        }

        // Mapa de estudiantes previos según snapshot
        Map<String, Map<String, Object>> snapshotMap = new HashMap<>();
        String snapshotJson = rol.getSnapshotEntregaEstudiantesJson();
        if (snapshotJson != null && !snapshotJson.isBlank()) {
            try {
                JsonNode root = objectMapper.readTree(snapshotJson);
                JsonNode estudiantesNode = root.has("estudiantes") ? root.get("estudiantes") : root;
                if (estudiantesNode.isArray()) {
                    for (JsonNode nodo : estudiantesNode) {
                        String codigo = nodo.path("studentCode").asText();
                        String fullName = nodo.path("fullName").asText(codigo);
                        int paid = nodo.path("paidInstallments").asInt(0);
                        boolean habilitado = nodo.has("habilitado")
                                ? nodo.path("habilitado").asBoolean()
                                : (cuotaRequerida <= 0 || paid >= cuotaRequerida);
                        Map<String, Object> data = new HashMap<>();
                        data.put("fullName", fullName);
                        data.put("paidInstallments", paid);
                        data.put("habilitado", habilitado);
                        snapshotMap.put(codigo, data);
                    }
                }
            } catch (Exception e) {
                log.warn("Error parseando snapshot de entrega para rol {}: {}", rolExamenId, e.getMessage());
            }
        }

        // Si la consulta externa no devolvió estudiantes o estamos en simulación sin datos, reconstruimos desde el snapshot
        if (estudiantesActuales.isEmpty() && !snapshotMap.isEmpty()) {
            estudiantesActuales = new ArrayList<>();
            for (Map.Entry<String, Map<String, Object>> entry : snapshotMap.entrySet()) {
                StudentItemDto s = new StudentItemDto();
                s.setStudentCode(entry.getKey());
                s.setFullName((String) entry.getValue().getOrDefault("fullName", entry.getKey()));
                s.setPaidInstallments((Integer) entry.getValue().getOrDefault("paidInstallments", 0));
                s.setTotalInstallments(5);
                estudiantesActuales.add(s);
            }
        }

        List<ConciliacionEntregaResponseDto.EstudianteRegularizadoDto> regularizados = new ArrayList<>();
        List<ConciliacionEntregaResponseDto.EstudianteEntregaDetalleDto> detalleActual = new ArrayList<>();

        int habilitadosInicial = 0;
        int habilitadosActual = 0;

        java.time.LocalDate fechaExamen = rol.getFecha();
        for (StudentItemDto estudiante : estudiantesActuales) {
            String codigo = estudiante.getStudentCode();
            int cuotasActuales = estudiante.getPaidInstallments() != null ? estudiante.getPaidInstallments() : 0;

            boolean estabaHabilitado = true;
            int cuotasPrevias = cuotasActuales;
            if (snapshotMap.containsKey(codigo)) {
                Map<String, Object> prev = snapshotMap.get(codigo);
                estabaHabilitado = Boolean.TRUE.equals(prev.get("habilitado"));
                cuotasPrevias = (Integer) prev.getOrDefault("paidInstallments", cuotasActuales);
                if (estabaHabilitado) {
                    habilitadosInicial++;
                }
            } else if (snapshotMap.isEmpty()) {
                habilitadosInicial = habilitadosActual;
            }

            // Simulación en local/sandbox: Si simular está activo y el estudiante no estaba habilitado, simular pago en caja
            if (simular && !estabaHabilitado) {
                cuotasActuales = Math.max(cuotaRequerida > 0 ? cuotaRequerida : 3, 3);
            }

            boolean habilitadoAhora = (cuotaRequerida <= 0 || cuotasActuales >= cuotaRequerida)
                    || estudiante.tieneAutorizacionFinancieraVigente(fechaExamen);
            if (habilitadoAhora) {
                habilitadosActual++;
            }

            boolean esRegularizado = !estabaHabilitado && habilitadoAhora;
            if (esRegularizado) {
                regularizados.add(ConciliacionEntregaResponseDto.EstudianteRegularizadoDto.builder()
                        .studentCode(codigo)
                        .fullName(estudiante.getFullName())
                        .cuotasPrevias(cuotasPrevias)
                        .cuotasActuales(cuotasActuales)
                        .build());
            }

            detalleActual.add(ConciliacionEntregaResponseDto.EstudianteEntregaDetalleDto.builder()
                    .studentCode(codigo)
                    .fullName(estudiante.getFullName())
                    .paidInstallments(cuotasActuales)
                    .totalInstallments(estudiante.getTotalInstallments() != null ? estudiante.getTotalInstallments() : 5)
                    .habilitado(habilitadoAhora)
                    .regularizado(esRegularizado)
                    .build());
        }

        return ConciliacionEntregaResponseDto.builder()
                .hayCambios(!regularizados.isEmpty())
                .cuotaRequerida(cuotaRequerida)
                .totalEstudiantes(estudiantesActuales.size())
                .totalHabilitadosInicial(habilitadosInicial)
                .totalHabilitadosActual(habilitadosActual)
                .estudiantesRegularizados(regularizados)
                .estudiantesActuales(detalleActual)
                .build();
    }
}
