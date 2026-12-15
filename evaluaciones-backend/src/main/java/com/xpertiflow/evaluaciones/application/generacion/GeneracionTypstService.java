package com.xpertiflow.evaluaciones.application.generacion;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.xpertiflow.evaluaciones.api.dto.TransicionEstadoRequestDto;
import com.xpertiflow.evaluaciones.api.dto.generacion.GeneracionRezagadosRequestDto;
import com.xpertiflow.evaluaciones.api.dto.generacion.GeneracionTypstRequestDto;
import com.xpertiflow.evaluaciones.api.dto.generacion.GeneracionTypstResultadoDto;
import com.xpertiflow.evaluaciones.api.dto.generacion.GeneracionColaItemDto;
import com.xpertiflow.evaluaciones.api.dto.generacion.GeneracionColaResponseDto;
import com.xpertiflow.evaluaciones.api.dto.generacion.DocumentoExamenDto;
import com.xpertiflow.evaluaciones.api.dto.generacion.ConfiguracionGeneracionResponseDto;
import com.xpertiflow.evaluaciones.api.dto.generacion.MapeoResultadoDto;
import com.xpertiflow.evaluaciones.api.dto.generacion.VarianteResultadoDto;
import com.xpertiflow.evaluaciones.api.dto.RecalificarOmrRequestDto;
import com.xpertiflow.evaluaciones.api.dto.generacion.GeneracionHistorialItemDto;
import com.xpertiflow.evaluaciones.api.dto.generacion.RestaurarGeneracionResponseDto;
import com.xpertiflow.evaluaciones.api.dto.generacion.PrevisualizacionTypstRequestDto;
import com.xpertiflow.evaluaciones.api.dto.gateway.GroupItemDto;
import com.xpertiflow.evaluaciones.api.dto.gateway.StudentItemDto;
import com.xpertiflow.evaluaciones.api.dto.gateway.TimeFrameDto;
import com.xpertiflow.evaluaciones.api.dto.ConfiguracionEvaluacionesDto;
import com.xpertiflow.evaluaciones.api.dto.ConfiguracionParcialDto;
import com.xpertiflow.evaluaciones.application.RolExamenService;
import com.xpertiflow.evaluaciones.application.ConfiguracionEvaluacionesService;
import com.xpertiflow.evaluaciones.application.OmrProcesamientoService;
import com.xpertiflow.evaluaciones.application.OrdenEstudiantes;
import com.xpertiflow.evaluaciones.config.AppProperties;
import com.xpertiflow.evaluaciones.domain.entity.AuditoriaEvaluacion;
import com.xpertiflow.evaluaciones.domain.entity.BancoPreguntas;
import com.xpertiflow.evaluaciones.domain.entity.CalificacionOmr;
import com.xpertiflow.evaluaciones.domain.entity.ExamenVariante;
import com.xpertiflow.evaluaciones.domain.entity.GeneracionTypstJob;
import com.xpertiflow.evaluaciones.domain.entity.MapeoEstudianteVariante;
import com.xpertiflow.evaluaciones.domain.entity.RolExamen;
import com.xpertiflow.evaluaciones.domain.enums.EstadoFlujo;
import com.xpertiflow.evaluaciones.domain.enums.ModalidadExamen;
import com.xpertiflow.evaluaciones.domain.enums.TipoParcial;
import com.xpertiflow.evaluaciones.domain.repository.AuditoriaEvaluacionRepository;
import com.xpertiflow.evaluaciones.domain.repository.BancoPreguntasRepository;
import com.xpertiflow.evaluaciones.domain.repository.CalificacionOmrRepository;
import com.xpertiflow.evaluaciones.domain.repository.ExamenVarianteRepository;
import com.xpertiflow.evaluaciones.domain.repository.GeneracionTypstJobRepository;
import com.xpertiflow.evaluaciones.domain.repository.MapeoEstudianteVarianteRepository;
import com.xpertiflow.evaluaciones.domain.repository.RolExamenRepository;
import com.xpertiflow.evaluaciones.infrastructure.messaging.RabbitMQConfig;
import com.xpertiflow.evaluaciones.infrastructure.gateway.UnitepcGatewayClient;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.Collections;
import java.util.HashSet;
import java.util.Map;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.ArrayList;
import java.util.stream.Collectors;
import java.util.Comparator;
import java.util.Set;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.time.LocalDateTime;

import com.xpertiflow.evaluaciones.domain.entity.SalaExamenVirtual;
import com.xpertiflow.evaluaciones.domain.repository.SalaExamenVirtualRepository;

@Slf4j
@Service
@RequiredArgsConstructor
public class GeneracionTypstService {

    private final RabbitTemplate rabbitTemplate;
    private final ObjectMapper objectMapper;
    private final BancoPreguntasRepository bancoRepository;
    private final RolExamenRepository rolRepository;
    private final ExamenVarianteRepository varianteRepository;
    private final GeneracionTypstJobRepository generacionTypstJobRepository;
    private final MapeoEstudianteVarianteRepository mapeoRepository;
    private final RolExamenService rolExamenService;
    private final ConfiguracionEvaluacionesService configuracionEvaluacionesService;
    private final AppProperties appProperties;
    private final UnitepcGatewayClient unitepcGatewayClient;
    private final com.xpertiflow.evaluaciones.application.VerificacionPoliticaService verificacionPoliticaService;
    private final com.xpertiflow.evaluaciones.application.PoliticaTiempoEvaluacionesService politicaTiempoEvaluacionesService;
    private final SalaExamenVirtualRepository salaRepository;
    private final CalificacionOmrRepository calificacionOmrRepository;
    private final AuditoriaEvaluacionRepository auditoriaEvaluacionRepository;
    private final OmrProcesamientoService omrProcesamientoService;
    private final com.xpertiflow.evaluaciones.application.ReprogramacionAgendaSyncService reprogramacionAgendaSyncService;

    private final Map<String, GeneracionTypstResultadoDto> estados = new ConcurrentHashMap<>();
    private static final Set<EstadoFlujo> ESTADOS_CON_DOCUMENTO = Set.of(
            EstadoFlujo.GENERADO,
            EstadoFlujo.IMPRESO,
            EstadoFlujo.ENTREGADO,
            EstadoFlujo.DEVUELTO,
            EstadoFlujo.PENDIENTE_NOTAS,
            EstadoFlujo.CALIFICADO
    );

    public GeneracionTypstResultadoDto solicitarGeneracion(GeneracionTypstRequestDto request) {
        return solicitarGeneracion(request, null);
    }

    public GeneracionTypstResultadoDto solicitarGeneracion(GeneracionTypstRequestDto request,
                                                            Authentication authentication) {
        RolExamen rol = rolRepository.findById(request.getRolExamenId())
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + request.getRolExamenId()));

        BancoPreguntas banco = bancoRepository.findById(request.getBancoPreguntasId())
                .orElseThrow(() -> new RuntimeException("Banco de preguntas no encontrado: " + request.getBancoPreguntasId()));

        verificacionPoliticaService.exigirVerificado(rol);
        politicaTiempoEvaluacionesService.exigirGeneracionHabilitada(rol, authentication);

        if (rol.getEstadoFlujo() != null && Set.of(EstadoFlujo.IMPRESO, EstadoFlujo.ENTREGADO, EstadoFlujo.DEVUELTO,
                EstadoFlujo.PENDIENTE_NOTAS, EstadoFlujo.CALIFICADO, EstadoFlujo.CONFIRMADO).contains(rol.getEstadoFlujo())) {
            boolean esAdmin = authentication != null && authentication.getAuthorities().stream()
                    .anyMatch(a -> "ROLE_ADMINISTRADOR_SISTEMA".equals(a.getAuthority()) || "ADMINISTRADOR_SISTEMA".equals(a.getAuthority()));
            if (!esAdmin) {
                throw new IllegalStateException("No se puede volver a generar el examen porque ya se encuentra en estado "
                        + rol.getEstadoFlujo().getValor() + ". Para corregir variantes o restaurar una versión previa generada, contacte al Administrador del Sistema.");
            }
        }

        String jobId = request.getJobId();
        if (jobId == null || jobId.isBlank()) {
            jobId = UUID.randomUUID().toString();
        }

        String basePath = appProperties.getStorage().getBasePath();
        String outputBase = request.getOutputBasePath();
        if (outputBase == null || outputBase.isBlank()) {
            outputBase = Path.of(basePath, "generados").toString();
        }
        // Normalizar slash para compatibilidad cross-platform en mensajes JSON
        outputBase = outputBase.replace("/", java.io.File.separator);

        List<Map<String, String>> estudiantes = obtenerEstudiantesOficiales(rol, request.getSeaGroupId());
        List<String> variantesSolicitadas = request.getVariantes();
        boolean modoSumativo = false;

        if (request.getCodigosEstudiantes() != null && !request.getCodigosEstudiantes().isEmpty()) {
            Set<String> seleccionados = request.getCodigosEstudiantes().stream()
                    .filter(Objects::nonNull)
                    .map(String::trim)
                    .filter(s -> !s.isBlank())
                    .collect(Collectors.toSet());
            estudiantes = estudiantes.stream()
                    .filter(e -> seleccionados.contains(
                            String.valueOf(e.getOrDefault("codigo_estudiante", e.getOrDefault("codigo", ""))).trim()))
                    .toList();
            if (estudiantes.isEmpty()) {
                throw new IllegalStateException("Ninguno de los estudiantes seleccionados pertenece a la nómina oficial del grupo.");
            }
            if (rol.getTipoParcial() == TipoParcial.SEGUNDA_INSTANCIA
                    && rol.getEstadoFlujo() != com.xpertiflow.evaluaciones.domain.enums.EstadoFlujo.VALIDADO) {
                List<ExamenVariante> variantesExistentes = varianteRepository.findByRolExamenId(rol.getId());
                if (!variantesExistentes.isEmpty()) {
                    Set<String> usadas = variantesExistentes.stream()
                            .map(ExamenVariante::getLetraVariante)
                            .filter(Objects::nonNull)
                            .collect(Collectors.toSet());
                    variantesSolicitadas = seleccionarSiguientesLetrasVariante(usadas, variantesSolicitadas.size());
                    modoSumativo = true;
                    if (request.getOutputBasePath() == null || request.getOutputBasePath().isBlank()) {
                        outputBase = Path.of(basePath, "generados", "rezagados", jobId)
                                .toString().replace("/", java.io.File.separator);
                    }
                }
            }
        }

        Map<String, Object> mensaje = new HashMap<>();
        mensaje.put("jobId", jobId);
        mensaje.put("rolExamenId", request.getRolExamenId());
        mensaje.put("bancoPreguntasId", request.getBancoPreguntasId());
        mensaje.put("variantes", variantesSolicitadas);
        Integer ratio = request.getRatioEstudiantesPorVariante();
        if (ratio == null) {
            ratio = configuracionEvaluacionesService.obtener().getRatioEstudiantesPorVariante();
        }
        if (ratio == null) {
            ratio = 5;
        }
        mensaje.put("ratioEstudiantesPorVariante", ratio);
        mensaje.put("configuracionGeneracion", configuracionParaWorker(
                rol.getTipoParcial() == null ? null : rol.getTipoParcial().getValor()));
        mensaje.put("soloVirtual", Boolean.TRUE.equals(request.getSoloVirtual()) || rol.getModalidad() == ModalidadExamen.VIRTUAL);
        if (modoSumativo) {
            mensaje.put("modoRezagados", true);
        }
        mensaje.put("outputBasePath", outputBase);
        mensaje.put("estudiantes", estudiantes);

        GeneracionTypstResultadoDto estadoInicial = new GeneracionTypstResultadoDto();
        estadoInicial.setJobId(jobId);
        estadoInicial.setRolExamenId(request.getRolExamenId());
        if (modoSumativo) {
            estadoInicial.setModoRezagados(true);
        }
        estadoInicial.setEstado("PENDIENTE");
        estadoInicial.setMensaje(modoSumativo
                ? "Generación sumativa encolada (" + String.join(", ", variantesSolicitadas) + ")"
                : "Generación encolada, esperando el motor de generación");
        estados.put(jobId, estadoInicial);
        guardarEstadoPersistente(estadoInicial);

        try {
            String json = objectMapper.writeValueAsString(mensaje);
            rabbitTemplate.convertAndSend(RabbitMQConfig.QUEUE_GENERACION_TYPST, json);
            log.info("Job {} encolado para generacion Typst del rol {}", jobId, request.getRolExamenId());
        } catch (JsonProcessingException e) {
            estados.remove(jobId, estadoInicial);
            throw new RuntimeException("Error al serializar mensaje RabbitMQ", e);
        } catch (RuntimeException e) {
            estados.remove(jobId, estadoInicial);
            throw e;
        }

        return estadoInicial;
    }

    /**
     * Genera y compila síncronamente una variante nueva y barajada (ej. C) para un estudiante
     * individual (incluidos simulados o de toma tardía) cuando dicha variante aún no existe en el lote.
     */
    public void generarVarianteNuevaParaEstudianteSync(String rolExamenId, String codigoEstudiante, String letraVariante) {
        RolExamen rol = rolRepository.findById(rolExamenId)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + rolExamenId));

        BancoPreguntas banco = bancoRepository.findTopByRolExamenIdOrderByFechaAprobacionDesc(rol.getId())
                .orElseThrow(() -> new RuntimeException("No existe banco de preguntas aprobado para el rol: " + rol.getId()));

        MapeoEstudianteVariante mapeo = mapeoRepository.findByRolExamenIdAndCodigoEstudiante(rolExamenId, codigoEstudiante)
                .orElseThrow(() -> new IllegalArgumentException("Estudiante no registrado en el rol: " + codigoEstudiante));

        String letra = letraVariante.trim().toUpperCase();
        String jobId = "IND-" + UUID.randomUUID();
        String outputBase = Path.of(appProperties.getStorage().getBasePath(), "generados", "rezagados", jobId)
                .toString().replace("/", java.io.File.separator);

        Map<String, String> estMap = new HashMap<>();
        estMap.put("codigo_estudiante", mapeo.getCodigoEstudiante().trim());
        estMap.put("nombres", mapeo.getNombres() != null ? mapeo.getNombres().trim() : "ESTUDIANTE");
        estMap.put("apellido_paterno", mapeo.getApellidoPaterno() != null ? mapeo.getApellidoPaterno().trim() : "");
        estMap.put("apellido_materno", mapeo.getApellidoMaterno() != null ? mapeo.getApellidoMaterno().trim() : "");

        Map<String, Object> mensaje = new HashMap<>();
        mensaje.put("jobId", jobId);
        mensaje.put("rolExamenId", rol.getId());
        mensaje.put("bancoPreguntasId", banco.getId());
        mensaje.put("variantes", List.of(letra));
        mensaje.put("ratioEstudiantesPorVariante", 1);
        mensaje.put("configuracionGeneracion", configuracionParaWorker(
                rol.getTipoParcial() == null ? null : rol.getTipoParcial().getValor()));
        mensaje.put("soloVirtual", rol.getModalidad() == ModalidadExamen.VIRTUAL);
        mensaje.put("modoRezagados", true);
        mensaje.put("outputBasePath", outputBase);
        mensaje.put("estudiantes", List.of(estMap));

        GeneracionTypstResultadoDto estadoInicial = new GeneracionTypstResultadoDto();
        estadoInicial.setJobId(jobId);
        estadoInicial.setRolExamenId(rol.getId());
        estadoInicial.setModoRezagados(true);
        estadoInicial.setEstado("PENDIENTE");
        estadoInicial.setMensaje("Compilando variante nueva " + letra + " para " + codigoEstudiante);
        estados.put(jobId, estadoInicial);
        guardarEstadoPersistente(estadoInicial);

        try {
            String json = objectMapper.writeValueAsString(mensaje);
            rabbitTemplate.convertAndSend(RabbitMQConfig.QUEUE_GENERACION_TYPST, json);
            log.info("Job individual {} encolado para rol={}, estudiante={}, variante={}",
                    jobId, rol.getId(), codigoEstudiante, letra);
        } catch (JsonProcessingException e) {
            estados.remove(jobId, estadoInicial);
            throw new RuntimeException("Error al serializar mensaje RabbitMQ para variante individual", e);
        }

        long limiteMs = System.currentTimeMillis() + 90_000L;
        while (System.currentTimeMillis() < limiteMs) {
            GeneracionTypstResultadoDto actual = consultarEstado(jobId);
            if (actual != null) {
                if ("COMPLETADO".equalsIgnoreCase(actual.getEstado())) {
                    return;
                }
                if ("ERROR".equalsIgnoreCase(actual.getEstado())) {
                    throw new RuntimeException("Error al compilar variante " + letra + ": " + actual.getMensaje());
                }
            }
            try {
                Thread.sleep(500L);
            } catch (InterruptedException ie) {
                Thread.currentThread().interrupt();
                throw new RuntimeException("Espera interrumpida compilando variante " + letra, ie);
            }
        }
        throw new RuntimeException("Tiempo de espera agotado al compilar la variante nueva " + letra);
    }

    public GeneracionTypstResultadoDto solicitarGeneracionRezagados(GeneracionRezagadosRequestDto request,
                                                                     Authentication authentication) {
        RolExamen rol = rolRepository.findById(request.getRolExamenId())
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + request.getRolExamenId()));

        BancoPreguntas banco = bancoRepository.findTopByRolExamenIdOrderByFechaAprobacionDesc(rol.getId())
                .orElseThrow(() -> new RuntimeException("No existe banco de preguntas aprobado para el rol: " + rol.getId()));

        Set<String> codigosSeleccionados = request.getCodigosEstudiantes().stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isBlank())
                .collect(Collectors.toSet());
        if (codigosSeleccionados.isEmpty()) {
            throw new IllegalArgumentException("Debes seleccionar al menos un estudiante rezagado.");
        }

        List<Map<String, String>> todosOficiales = obtenerEstudiantesOficiales(rol, request.getSeaGroupId());
        List<Map<String, String>> estudiantesFiltrados = todosOficiales.stream()
                .filter(e -> codigosSeleccionados.contains(String.valueOf(e.getOrDefault("codigo_estudiante", "")).trim()))
                .toList();
        if (estudiantesFiltrados.isEmpty()) {
            throw new IllegalArgumentException("Ninguno de los estudiantes seleccionados figura en la nómina oficial del grupo.");
        }

        Set<String> letrasUsadas = varianteRepository.findByRolExamenId(rol.getId()).stream()
                .map(ExamenVariante::getLetraVariante)
                .filter(Objects::nonNull)
                .map(s -> s.trim().toUpperCase())
                .collect(Collectors.toSet());

        int cantidadVariantes = request.getCantidadVariantes() != null ? request.getCantidadVariantes() : 1;
        List<String> nuevasLetras = seleccionarSiguientesLetrasVariante(letrasUsadas, cantidadVariantes);

        int ratio = Math.max(1, (int) Math.ceil((double) estudiantesFiltrados.size() / nuevasLetras.size()));
        Map<String, Object> configWorker = configuracionParaWorker(
                rol.getTipoParcial() == null ? null : rol.getTipoParcial().getValor());
        if (request.getCantidadPreguntas() != null && request.getCantidadPreguntas() > 0) {
            int total = request.getCantidadPreguntas();
            int facil = Math.max(1, (int) Math.round(total * 0.25));
            int dificil = Math.max(1, (int) Math.round(total * 0.25));
            int medio = Math.max(0, total - facil - dificil);
            configWorker = new HashMap<>(configWorker);
            configWorker.put("totalPreguntas", total);
            configWorker.put("facil", facil);
            configWorker.put("medio", medio);
            configWorker.put("dificil", dificil);
        }

        String jobId = "REZ-" + UUID.randomUUID();
        String solicitadoPor = (authentication != null && authentication.getName() != null && !authentication.getName().isBlank())
                ? authentication.getName().trim()
                : "SISTEMA";
        String outputBase = Path.of(appProperties.getStorage().getBasePath(), "generados", "rezagados", jobId)
                .toString().replace("/", java.io.File.separator);

        Map<String, Object> mensaje = new HashMap<>();
        mensaje.put("jobId", jobId);
        mensaje.put("rolExamenId", rol.getId());
        mensaje.put("bancoPreguntasId", banco.getId());
        mensaje.put("variantes", nuevasLetras);
        mensaje.put("ratioEstudiantesPorVariante", ratio);
        mensaje.put("configuracionGeneracion", configWorker);
        mensaje.put("soloVirtual", rol.getModalidad() == ModalidadExamen.VIRTUAL);
        mensaje.put("modoRezagados", true);
        mensaje.put("solicitadoPor", solicitadoPor);
        mensaje.put("outputBasePath", outputBase);
        mensaje.put("estudiantes", estudiantesFiltrados);

        GeneracionTypstResultadoDto estadoInicial = new GeneracionTypstResultadoDto();
        estadoInicial.setJobId(jobId);
        estadoInicial.setRolExamenId(rol.getId());
        estadoInicial.setModoRezagados(true);
        estadoInicial.setSolicitadoPor(solicitadoPor);
        estadoInicial.setEstado("PENDIENTE");
        estadoInicial.setMensaje("Generación de variantes para rezagados encolada (" + String.join(", ", nuevasLetras) + ")");
        estados.put(jobId, estadoInicial);
        guardarEstadoPersistente(estadoInicial);

        try {
            String json = objectMapper.writeValueAsString(mensaje);
            rabbitTemplate.convertAndSend(RabbitMQConfig.QUEUE_GENERACION_TYPST, json);
            log.info("Job rezagados {} encolado para rol {} con variantes {} y {} estudiantes",
                    jobId, rol.getId(), nuevasLetras, estudiantesFiltrados.size());
        } catch (JsonProcessingException e) {
            estados.remove(jobId, estadoInicial);
            throw new RuntimeException("Error al serializar mensaje RabbitMQ para rezagados", e);
        }

        return estadoInicial;
    }

    private List<String> seleccionarSiguientesLetrasVariante(Set<String> usadas, int cantidad) {
        List<String> catalogo = new ArrayList<>(26 + 26 * 26);
        for (char c = 'A'; c <= 'Z'; c++) {
            catalogo.add(String.valueOf(c));
        }
        for (char c1 = 'A'; c1 <= 'Z'; c1++) {
            for (char c2 = 'A'; c2 <= 'Z'; c2++) {
                catalogo.add("" + c1 + c2);
            }
        }
        List<String> elegidas = new ArrayList<>();
        for (String letra : catalogo) {
            if (!usadas.contains(letra)) {
                elegidas.add(letra);
                if (elegidas.size() >= cantidad) break;
            }
        }
        if (elegidas.size() < cantidad) {
            throw new IllegalStateException("No hay suficientes letras de variante disponibles.");
        }
        return elegidas;
    }

    /**
     * Genera un PDF temporal con los reactivos que están en revisión en el
     * navegador. No crea banco, variantes, mapeos ni cambia el estado del rol.
     */
    public GeneracionTypstResultadoDto solicitarPrevisualizacion(PrevisualizacionTypstRequestDto request) {
        RolExamen rol = rolRepository.findById(request.getRolExamenId())
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + request.getRolExamenId()));

        String jobId = request.getJobId();
        if (jobId == null || jobId.isBlank()) jobId = "PREVIEW-" + UUID.randomUUID();
        String previewDirectory = jobId.replaceAll("[^A-Za-z0-9_-]", "_");

        String outputBase = Path.of(appProperties.getStorage().getBasePath(), "generados", "previsualizaciones", previewDirectory).toString()
                .replace("/", java.io.File.separator);
        Map<String, Object> mensaje = new HashMap<>();
        mensaje.put("jobId", jobId);
        mensaje.put("rolExamenId", request.getRolExamenId());
        mensaje.put("modoPrevisualizacion", true);
        mensaje.put("modoVerificacion", Boolean.TRUE.equals(request.getModoVerificacion()));
        mensaje.put("incluirClave", Boolean.TRUE.equals(request.getIncluirClave()));
        mensaje.put("preguntasPreview", request.getPreguntas());
        mensaje.put("outputBasePath", outputBase);
        mensaje.put("configuracionGeneracion", configuracionParaWorker(
                rol.getTipoParcial() == null ? null : rol.getTipoParcial().getValor()));

        GeneracionTypstResultadoDto estadoInicial = new GeneracionTypstResultadoDto();
        estadoInicial.setJobId(jobId);
        estadoInicial.setRolExamenId(request.getRolExamenId());
        estadoInicial.setEstado("PENDIENTE");
        estadoInicial.setModoPrevisualizacion(true);
        estadoInicial.setMensaje("Previsualización Typst encolada, esperando el motor de generación");
        estadoInicial.setVariantes(List.of());
        estadoInicial.setMapeos(List.of());
        estados.put(jobId, estadoInicial);
        guardarEstadoPersistente(estadoInicial);

        try {
            rabbitTemplate.convertAndSend(RabbitMQConfig.QUEUE_GENERACION_TYPST,
                    objectMapper.writeValueAsString(mensaje));
        } catch (JsonProcessingException | RuntimeException exception) {
            estados.remove(jobId, estadoInicial);
            throw new RuntimeException("No se pudo encolar la previsualización Typst", exception);
        }
        return estadoInicial;
    }

    /**
     * La generación debe usar la nómina oficial del grupo SEA. Los mapeos de
     * variante se crean recién al persistir el resultado y nunca pueden ser
     * la fuente inicial de estudiantes.
     */
    private List<Map<String, String>> obtenerEstudiantesOficiales(RolExamen rol, String groupIdSolicitado) {
        if (rol.getSeaGroupId() == null || rol.getSeaGroupId().isBlank()) {
            throw new RuntimeException("No se puede preparar el examen porque este rol de examen no tiene un grupo oficial asociado");
        }

        // El groupId enviado por el navegador solo sirve como referencia de
        // preparación. Se vuelve a validar contra SEA para evitar que un dato
        // antiguo termine cargando la nómina de otro grupo.
        String groupIdOficial = resolverGrupoOficial(rol);
        if (groupIdOficial == null || groupIdOficial.isBlank()) {
            throw new RuntimeException("No se encontró el grupo oficial en los servicios institucionales; no se puede preparar el examen");
        }
        // Algunos roles importados pueden traer un groupId antiguo o de otra
        // asignatura que usa el mismo código de grupo. Una vez resuelto el
        // grupo correcto por asignatura, grupo y docente, se deja corregido
        // también en el rol para las siguientes operaciones.
        if (groupIdOficial != null && !groupIdOficial.equals(rol.getSeaGroupId())) {
            rol.setSeaGroupId(groupIdOficial);
            rolRepository.save(rol);
        }
        String docenteOficial = rolExamenService.resolverNombreDocenteOficial(rol);
        if (docenteOficial == null || docenteOficial.isBlank()) {
            throw new RuntimeException("No se encontró el docente oficial en los servicios institucionales; no se puede preparar el examen");
        }
        if (!docenteOficial.equalsIgnoreCase(rol.getDocenteNombre())) {
            rol.setDocenteNombre(docenteOficial);
            rolRepository.save(rol);
        }
        List<StudentItemDto> estudiantes = unitepcGatewayClient.getStudentsByGroup(groupIdOficial);
        if (estudiantes == null || estudiantes.isEmpty()) {
            throw new RuntimeException("No se encontraron estudiantes inscritos en la nómina oficial del grupo. Verifique la asignatura, el grupo y el docente");
        }

        List<Map<String, String>> resultado = new ArrayList<>();
        for (StudentItemDto estudiante : estudiantes) {
            if (estudiante.getStudentCode() == null || estudiante.getStudentCode().isBlank()
                    || estudiante.getFullName() == null || estudiante.getFullName().isBlank()) {
            throw new RuntimeException("La nómina oficial contiene un estudiante sin código o nombre completo");
            }
            resultado.add(Map.of(
                    "codigo_estudiante", estudiante.getStudentCode(),
                    "nombres", estudiante.getFullName(),
                    "apellido_paterno", "",
                    "apellido_materno", ""
            ));
        }
        resultado.sort(Comparator.comparing(
                item -> item.get("codigo_estudiante"),
                OrdenEstudiantes.comparadorCodigo()));
        return resultado;
    }

    private Map<String, Object> configuracionParaWorker(String tipoParcial) {
        ConfiguracionEvaluacionesDto configuracion = configuracionEvaluacionesService.obtener();
        Map<String, Object> resultado = new HashMap<>();
        resultado.put("tipoParcial", tipoParcial);
        resultado.put("formatoHoja", configuracion.getFormatoHoja());
        resultado.put("tipoLetra", configuracion.getTipoLetra());
        resultado.put("tamanoLetraPt", configuracion.getTamanoLetraPt());
        resultado.put("espaciadoLeading", configuracion.getEspaciadoLeading());
        resultado.put("estructuraPreguntas", configuracion.getEstructuraPreguntas());
        return resultado;
    }

    /**
     * Resuelve nuevamente el grupo en SEA por asignatura, código de grupo y
     * docente. Esto evita que un rol antiguo con TA-01, por ejemplo, consulte
     * accidentalmente la nómina de otra asignatura que también usa TA-01.
     */
    private String resolverGrupoOficial(RolExamen rol) {
        return rolExamenService.resolverGrupoOficial(rol);
    }

    public GeneracionTypstResultadoDto consultarEstado(String jobId) {
        GeneracionTypstResultadoDto estado = estados.get(jobId);
        if (estado != null) {
            return estado;
        }
        return generacionTypstJobRepository.findById(jobId)
                .map(this::reconstruirResultadoPersistido)
                .orElse(null);
    }

    @Transactional(readOnly = true)
    public DocumentoExamenDto consultarDocumentoExamen(String rolExamenId) {
        RolExamen rol = rolRepository.findById(rolExamenId)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + rolExamenId));

        if (rol.getEstadoFlujo() == null || !ESTADOS_CON_DOCUMENTO.contains(rol.getEstadoFlujo())) {
            throw new RuntimeException("El examen solo está disponible después de completar la generación");
        }

        ExamenVariante variante = varianteRepository.findByRolExamenIdAndLetraVariante(rolExamenId, "A")
                .orElseGet(() -> varianteRepository.findByRolExamenId(rolExamenId).stream().findFirst()
                        .orElseThrow(() -> new RuntimeException("No existe un examen generado para el rol de examen")));

        if (variante.getArchivoPdfPath() == null || variante.getArchivoPdfPath().isBlank()) {
            throw new RuntimeException("El examen generado no tiene un PDF disponible");
        }

        Path archivo = Paths.get(variante.getArchivoPdfPath());
        return DocumentoExamenDto.builder()
                .rolExamenId(rolExamenId)
                .variante(variante.getLetraVariante())
                .archivoPdfPath(variante.getArchivoPdfPath())
                .nombreArchivo(archivo.getFileName().toString())
                .build();
    }

    @Transactional(readOnly = true)
    public List<DocumentoExamenDto> listarDocumentosExamen(String rolExamenId) {
        RolExamen rol = rolRepository.findById(rolExamenId)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + rolExamenId));

        if (rol.getEstadoFlujo() == null || !ESTADOS_CON_DOCUMENTO.contains(rol.getEstadoFlujo())) {
            throw new RuntimeException("El examen solo está disponible después de completar la generación");
        }

        List<ExamenVariante> variantes = varianteRepository.findByRolExamenId(rolExamenId).stream()
                .filter(v -> v.getArchivoPdfPath() != null && !v.getArchivoPdfPath().isBlank())
                .sorted(Comparator.comparing(ExamenVariante::getLetraVariante, Comparator.nullsLast(String::compareTo)))
                .toList();

        if (variantes.isEmpty()) {
            throw new RuntimeException("No existe un examen generado para el rol de examen");
        }

        Map<String, List<String>> letrasPorPdf = new LinkedHashMap<>();
        for (ExamenVariante v : variantes) {
            letrasPorPdf.computeIfAbsent(v.getArchivoPdfPath(), k -> new ArrayList<>()).add(v.getLetraVariante());
        }

        Map<String, List<String>> estudiantesPorLetra = new HashMap<>();
        for (MapeoEstudianteVariante m : mapeoRepository.findByRolExamenId(rolExamenId)) {
            if (m.getLetraVariante() == null) continue;
            String nombre = ((m.getNombres() != null ? m.getNombres().trim() : "") + " "
                    + (m.getApellidoPaterno() != null ? m.getApellidoPaterno().trim() : "") + " "
                    + (m.getApellidoMaterno() != null ? m.getApellidoMaterno().trim() : "")).trim().replaceAll(" +", " ");
            String etiqueta = "[" + (m.getCodigoEstudiante() != null ? m.getCodigoEstudiante().trim() : "") + "] " + nombre;
            estudiantesPorLetra
                    .computeIfAbsent(m.getLetraVariante().trim().toUpperCase(), k -> new ArrayList<>())
                    .add(etiqueta);
        }

        List<DocumentoExamenDto> resultado = new ArrayList<>();
        for (Map.Entry<String, List<String>> entry : letrasPorPdf.entrySet()) {
            Path archivo = Paths.get(entry.getKey());
            List<String> estudiantesTanda = new ArrayList<>();
            for (String letra : entry.getValue()) {
                if (letra != null) {
                    estudiantesTanda.addAll(estudiantesPorLetra.getOrDefault(letra.trim().toUpperCase(), List.of()));
                }
            }
            resultado.add(DocumentoExamenDto.builder()
                    .rolExamenId(rolExamenId)
                    .variante(String.join(", ", entry.getValue()))
                    .archivoPdfPath(entry.getKey())
                    .nombreArchivo(archivo.getFileName().toString())
                    .estudiantes(estudiantesTanda)
                    .build());
        }
        return resultado;
    }

    /**
     * Consulta la configuración ya persistida de una generación. Esta vista
     * permite auditar variantes, patrones y asignaciones después de cerrar el
     * diálogo de generación o reiniciar el navegador.
     */
    @Transactional(readOnly = true)
    public ConfiguracionGeneracionResponseDto consultarConfiguracion(String rolExamenId) {
        rolRepository.findById(rolExamenId)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + rolExamenId));

        List<VarianteResultadoDto> variantes = varianteRepository.findByRolExamenId(rolExamenId).stream()
                .sorted(Comparator.comparing(ExamenVariante::getLetraVariante))
                .map(variante -> {
                    VarianteResultadoDto dto = new VarianteResultadoDto();
                    dto.setLetra(variante.getLetraVariante());
                    dto.setSemilla(variante.getSemillaPermutacion());
                    dto.setTotalPreguntas(variante.getTotalPreguntas());
                    dto.setArchivoPdfPath(variante.getArchivoPdfPath());
                    dto.setArchivoTypstPath(variante.getArchivoTypstPath());
                    dto.setArchivoRemarkXlsxPath(variante.getArchivoRemarkXlsxPath());
                    return dto;
                })
                .toList();

        List<MapeoResultadoDto> mapeos = mapeoRepository.findByRolExamenId(rolExamenId).stream()
                .sorted(Comparator.comparing(
                        MapeoEstudianteVariante::getCodigoEstudiante,
                        OrdenEstudiantes.comparadorCodigo()))
                .map(mapeo -> {
                    MapeoResultadoDto dto = new MapeoResultadoDto();
                    dto.setCodigoEstudiante(mapeo.getCodigoEstudiante());
                    dto.setNombres(mapeo.getNombres());
                    dto.setApellidoPaterno(mapeo.getApellidoPaterno());
                    dto.setApellidoMaterno(mapeo.getApellidoMaterno());
                    dto.setLetraVariante(mapeo.getLetraVariante());
                    dto.setHashControl(mapeo.getHashControlSeguridad());
                    dto.setCuadernilloPdfPath(mapeo.getCuadernilloIndividualPdf());
                    return dto;
                })
                .toList();

        ConfiguracionGeneracionResponseDto respuesta = new ConfiguracionGeneracionResponseDto();
        respuesta.setRolExamenId(rolExamenId);
        respuesta.setVariantes(variantes);
        respuesta.setMapeos(mapeos);
        return respuesta;
    }

    /**
     * Consulta el historial de todos los trabajos de generación Typst registrados
     * para una evaluación y determina cuál de ellos coincide con la asignación activa.
     */
    @Transactional(readOnly = true)
    public List<GeneracionHistorialItemDto> listarHistorial(String rolExamenId) {
        rolRepository.findById(rolExamenId)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + rolExamenId));

        List<GeneracionTypstJob> jobs = generacionTypstJobRepository.findByRolExamenIdOrderBySolicitadoEnDesc(rolExamenId);
        if (jobs.isEmpty()) {
            return Collections.emptyList();
        }

        List<MapeoEstudianteVariante> mapeosActuales = mapeoRepository.findByRolExamenId(rolExamenId);
        Map<String, String> activeVariantMap = mapeosActuales.stream()
                .filter(m -> m.getCodigoEstudiante() != null && m.getLetraVariante() != null)
                .collect(Collectors.toMap(
                        m -> m.getCodigoEstudiante().trim(),
                        m -> m.getLetraVariante().trim().toUpperCase(),
                        (a, b) -> a));

        List<GeneracionHistorialItemDto> historial = new ArrayList<>();
        for (GeneracionTypstJob job : jobs) {
            GeneracionTypstResultadoDto dto = reconstruirResultadoPersistido(job);
            boolean esActiva = false;
            if (!activeVariantMap.isEmpty() && dto.getMapeos() != null && !dto.getMapeos().isEmpty()) {
                long coincidentes = dto.getMapeos().stream()
                        .filter(m -> m.getCodigoEstudiante() != null && m.getLetraVariante() != null)
                        .filter(m -> m.getLetraVariante().trim().equalsIgnoreCase(activeVariantMap.get(m.getCodigoEstudiante().trim())))
                        .count();
                esActiva = coincidentes > 0 && coincidentes == dto.getMapeos().size();
            }

            historial.add(GeneracionHistorialItemDto.builder()
                    .jobId(job.getJobId())
                    .rolExamenId(job.getRolExamenId())
                    .estado(job.getEstado())
                    .mensaje(job.getMensaje())
                    .solicitadoEn(job.getSolicitadoEn())
                    .actualizadoEn(job.getActualizadoEn())
                    .totalEstudiantes(dto.getMapeos() != null ? dto.getMapeos().size() : 0)
                    .totalVariantes(dto.getVariantes() != null ? dto.getVariantes().size() : 0)
                    .esVersionActiva(esActiva)
                    .mapeos(dto.getMapeos())
                    .variantes(dto.getVariantes())
                    .build());
        }
        return historial;
    }

    /**
     * Restaura los mapeos de estudiantes a variantes de un trabajo de generación histórico.
     * Si ya existen cartillas calificadas en OMR, sincroniza la letra de variante de cada
     * estudiante y dispara la recalificación automática para re-evaluar contra el patrón correcto.
     */
    @Transactional
    public RestaurarGeneracionResponseDto restaurarGeneracion(String rolExamenId, String jobId, Authentication authentication, String ipOrigen) {
        RolExamen rol = rolRepository.findById(rolExamenId)
                .orElseThrow(() -> new IllegalArgumentException("Rol de examen no encontrado: " + rolExamenId));

        GeneracionTypstJob job = generacionTypstJobRepository.findById(jobId)
                .orElseThrow(() -> new IllegalArgumentException("Trabajo de generación no encontrado: " + jobId));

        if (!rolExamenId.equals(job.getRolExamenId())) {
            throw new IllegalArgumentException("El trabajo de generación no corresponde al rol de examen indicado.");
        }

        GeneracionTypstResultadoDto resultado;
        try {
            resultado = objectMapper.readValue(job.getResultadoJson(), GeneracionTypstResultadoDto.class);
        } catch (Exception e) {
            throw new IllegalStateException("No se pudo leer el resultado histórico de la generación: " + e.getMessage(), e);
        }

        if (resultado == null || resultado.getMapeos() == null || resultado.getMapeos().isEmpty()) {
            throw new IllegalStateException("La generación seleccionada no contiene mapeos de estudiantes para restaurar.");
        }

        // 1. Reemplazar mapeos actuales con los de la versión seleccionada
        mapeoRepository.deleteByRolExamenId(rolExamenId);
        mapeoRepository.flush();

        String groupIdOficial = rol.getSeaGroupId() != null && !rol.getSeaGroupId().isBlank()
                ? rol.getSeaGroupId() : rol.getGrupo();
        Map<String, StudentItemDto> gatewayStudentsMap = Collections.emptyMap();
        try {
            List<StudentItemDto> gatewayStudents = unitepcGatewayClient.getStudentsByGroup(groupIdOficial);
            if (gatewayStudents != null) {
                gatewayStudentsMap = gatewayStudents.stream()
                        .filter(s -> s.getStudentCode() != null)
                        .collect(Collectors.toMap(StudentItemDto::getStudentCode, s -> s, (a, b) -> a));
            }
        } catch (Exception ex) {
            log.warn("No se pudo obtener información de toma de grupos del Gateway al restaurar rol {}: {}", rolExamenId, ex.getMessage());
        }

        Map<String, String> estudianteAVarianteRestaurada = new HashMap<>();

        for (MapeoResultadoDto dto : resultado.getMapeos()) {
            if (dto.getCodigoEstudiante() == null || dto.getCodigoEstudiante().isBlank()) {
                continue;
            }
            String letra = dto.getLetraVariante();
            String varianteId = String.format("VAR-%s-%s", rolExamenId, letra);
            MapeoEstudianteVariante mapeo = new MapeoEstudianteVariante();
            mapeo.setRolExamenId(rolExamenId);
            mapeo.setVarianteId(varianteId);
            mapeo.setCodigoEstudiante(dto.getCodigoEstudiante());
            mapeo.setNombres(dto.getNombres() != null ? dto.getNombres().trim() : "");
            mapeo.setApellidoPaterno(valorODefault(dto.getApellidoPaterno(), ""));
            mapeo.setApellidoMaterno(valorODefault(dto.getApellidoMaterno(), ""));
            mapeo.setLetraVariante(letra);
            mapeo.setHashControlSeguridad(dto.getHashControl());
            mapeo.setCuadernilloIndividualPdf(dto.getCuadernilloPdfPath());
            mapeo.setEstadoAsistencia("PRESENTE");

            StudentItemDto gwEst = gatewayStudentsMap.get(dto.getCodigoEstudiante().trim());
            if (gwEst != null) {
                mapeo.setSeaEnrollCreatedAt(gwEst.getEnrollCreatedAt());
                mapeo.setSeaEnrollUpdatedAt(gwEst.getEnrollUpdatedAt());
            }

            mapeoRepository.save(mapeo);
            estudianteAVarianteRestaurada.put(dto.getCodigoEstudiante().trim(), letra);
        }

        // 2. Si el job histórico incluye rutas de archivos de variantes, actualizar si existen
        if (resultado.getVariantes() != null) {
            for (VarianteResultadoDto vDto : resultado.getVariantes()) {
                varianteRepository.findByRolExamenIdAndLetraVariante(rolExamenId, vDto.getLetra()).ifPresent(v -> {
                    if (vDto.getArchivoPdfPath() != null && !vDto.getArchivoPdfPath().isBlank()) {
                        v.setArchivoPdfPath(vDto.getArchivoPdfPath());
                    }
                    if (vDto.getArchivoTypstPath() != null && !vDto.getArchivoTypstPath().isBlank()) {
                        v.setArchivoTypstPath(vDto.getArchivoTypstPath());
                    }
                    if (vDto.getArchivoRemarkXlsxPath() != null && !vDto.getArchivoRemarkXlsxPath().isBlank()) {
                        v.setArchivoRemarkXlsxPath(vDto.getArchivoRemarkXlsxPath());
                    }
                    varianteRepository.save(v);
                });
            }
        }

        // 3. Actualizar conteo de estudiantes inscritos en el rol
        rol.setEstudiantesInscritosCount(resultado.getMapeos().size());
        rolRepository.save(rol);

        // 4. Si ya existen calificaciones OMR registradas, actualizar la letra de variante para cada estudiante
        List<CalificacionOmr> calificaciones = calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolExamenId);
        int calificacionesActualizadas = 0;
        if (!calificaciones.isEmpty()) {
            for (CalificacionOmr cal : calificaciones) {
                String nuevaLetra = estudianteAVarianteRestaurada.get(cal.getCodigoEstudiante().trim());
                if (nuevaLetra != null && !nuevaLetra.isBlank()) {
                    cal.setLetraVariante(nuevaLetra);
                    calificacionOmrRepository.save(cal);
                    calificacionesActualizadas++;
                }
            }
            calificacionOmrRepository.flush();

            // Si el estado permite recalificación, recalificar con el motor OMR automáticamente
            if (rol.getEstadoFlujo() != null && Set.of(EstadoFlujo.DEVUELTO, EstadoFlujo.PENDIENTE_NOTAS,
                    EstadoFlujo.CALIFICADO, EstadoFlujo.CONFIRMADO).contains(rol.getEstadoFlujo())) {
                try {
                    RecalificarOmrRequestDto reqRecalificar = new RecalificarOmrRequestDto();
                    reqRecalificar.setMotivo("Restauración a versión de generación previa (Job " + jobId + ")");
                    omrProcesamientoService.recalificarEvaluacion(rolExamenId, reqRecalificar, authentication, ipOrigen);
                    log.info("Recalificación OMR completada tras restaurar generación {} en rol {}", jobId, rolExamenId);
                } catch (Exception ex) {
                    log.error("Error al recalificar automáticamente tras restaurar generación {} en rol {}", jobId, rolExamenId, ex);
                }
            }
        }

        // 5. Registrar auditoría formal inmutable
        String usuario = authentication != null && authentication.getName() != null ? authentication.getName() : "ADMINISTRADOR_SISTEMA";
        try {
            Map<String, Object> auditoriaData = new LinkedHashMap<>();
            auditoriaData.put("accion", "RESTAURACION_VERSION_GENERACION");
            auditoriaData.put("jobIdRestaurado", jobId);
            auditoriaData.put("totalMapeosRestaurados", resultado.getMapeos().size());
            auditoriaData.put("calificacionesActualizadas", calificacionesActualizadas);
            auditoriaData.put("fechaRestauracion", LocalDateTime.now().toString());

            auditoriaEvaluacionRepository.save(AuditoriaEvaluacion.builder()
                    .rolExamen(rol)
                    .etapaOrigen(rol.getEstadoFlujo() != null ? rol.getEstadoFlujo().getValor() : "DESCONOCIDO")
                    .etapaDestino(rol.getEstadoFlujo() != null ? rol.getEstadoFlujo().getValor() : "DESCONOCIDO")
                    .accion("RESTAURACION_VERSION_GENERACION")
                    .usuario(usuario)
                    .ipOrigen(ipOrigen != null && !ipOrigen.isBlank() ? ipOrigen : "127.0.0.1")
                    .detallesJson(objectMapper.writeValueAsString(auditoriaData))
                    .build());
        } catch (Exception ex) {
            log.error("Error al registrar auditoría de restauración de generación", ex);
        }

        return RestaurarGeneracionResponseDto.builder()
                .rolExamenId(rolExamenId)
                .jobIdRestaurado(jobId)
                .totalMapeosRestaurados(resultado.getMapeos().size())
                .totalCalificacionesRecalibradas(calificacionesActualizadas)
                .mensaje("Se restauró con éxito la versión de generación (" + resultado.getMapeos().size() + " estudiantes asignados"
                        + (calificacionesActualizadas > 0 ? ", " + calificacionesActualizadas + " calificaciones OMR sincronizadas y recalificadas" : "") + ").")
                .build();
    }

    /**
     * Expone una vista operativa de las solicitudes que conoce el backend y
     * la cantidad real de mensajes todavía pendientes en RabbitMQ. El detalle
     * de cada mensaje no se extrae consumiendo la cola, para no alterar el
     * procesamiento del worker.
     */
    public GeneracionColaResponseDto listarCola() {
        GeneracionColaResponseDto respuesta = new GeneracionColaResponseDto();
        respuesta.setCola(RabbitMQConfig.QUEUE_GENERACION_TYPST);
        respuesta.setMensajesPendientes(contarMensajesPendientes());
        respuesta.setTareas(estados.values().stream()
                .sorted(Comparator.comparing(GeneracionTypstResultadoDto::getJobId,
                        Comparator.nullsLast(Comparator.reverseOrder())))
                .limit(50)
                .map(this::mapearTareaCola)
                .toList());
        return respuesta;
    }

    public void actualizarEstado(GeneracionTypstResultadoDto resultado) {
        estados.put(resultado.getJobId(), resultado);
        guardarEstadoPersistente(resultado);
        log.info("Job {} actualizado a estado {}", resultado.getJobId(), resultado.getEstado());
    }

    /**
     * Guarda el estado fuera de la memoria del proceso. Esto permite que otra
     * instancia del backend, o una instancia reiniciada, responda el polling
     * del navegador. No se copia el contenido cifrado del examen al historial.
     */
    private void guardarEstadoPersistente(GeneracionTypstResultadoDto resultado) {
        if (resultado == null || resultado.getJobId() == null || resultado.getJobId().isBlank()) return;
        try {
            GeneracionTypstJob registro = generacionTypstJobRepository.findById(resultado.getJobId())
                    .orElseGet(GeneracionTypstJob::new);
            registro.setJobId(resultado.getJobId());
            registro.setRolExamenId(resultado.getRolExamenId() == null ? "" : resultado.getRolExamenId());
            registro.setEstado(resultado.getEstado() == null ? "PENDIENTE" : resultado.getEstado());
            registro.setMensaje(resultado.getMensaje());
            registro.setResultadoJson(objectMapper.writeValueAsString(resumenResultado(resultado)));
            if (registro.getSolicitadoEn() == null) registro.setSolicitadoEn(LocalDateTime.now());
            registro.setActualizadoEn(LocalDateTime.now());
            generacionTypstJobRepository.save(registro);
        } catch (Exception exception) {
            // El historial no debe interrumpir la generación ni el ACK de RabbitMQ.
            log.error("No se pudo persistir el estado del job {}", resultado.getJobId(), exception);
        }
    }

    private GeneracionTypstResultadoDto reconstruirResultadoPersistido(GeneracionTypstJob registro) {
        try {
            return objectMapper.readValue(registro.getResultadoJson(), GeneracionTypstResultadoDto.class);
        } catch (Exception exception) {
            GeneracionTypstResultadoDto resultado = new GeneracionTypstResultadoDto();
            resultado.setJobId(registro.getJobId());
            resultado.setRolExamenId(registro.getRolExamenId());
            resultado.setEstado(registro.getEstado());
            resultado.setMensaje(registro.getMensaje());
            resultado.setVariantes(List.of());
            resultado.setMapeos(List.of());
            return resultado;
        }
    }

    private GeneracionTypstResultadoDto resumenResultado(GeneracionTypstResultadoDto original) {
        GeneracionTypstResultadoDto resumen = new GeneracionTypstResultadoDto();
        resumen.setJobId(original.getJobId());
        resumen.setRolExamenId(original.getRolExamenId());
        resumen.setEstado(original.getEstado());
        resumen.setMensaje(original.getMensaje());
        resumen.setModoPrevisualizacion(original.getModoPrevisualizacion());

        List<VarianteResultadoDto> variantes = new ArrayList<>();
        if (original.getVariantes() != null) {
            for (VarianteResultadoDto originalVariante : original.getVariantes()) {
                VarianteResultadoDto variante = new VarianteResultadoDto();
                variante.setLetra(originalVariante.getLetra());
                variante.setSemilla(originalVariante.getSemilla());
                variante.setTotalPreguntas(originalVariante.getTotalPreguntas());
                variante.setArchivoPdfPath(originalVariante.getArchivoPdfPath());
                variante.setArchivoTypstPath(originalVariante.getArchivoTypstPath());
                variante.setArchivoRemarkXlsxPath(originalVariante.getArchivoRemarkXlsxPath());
                variantes.add(variante);
            }
        }
        resumen.setVariantes(variantes);

        List<MapeoResultadoDto> mapeos = new ArrayList<>();
        if (original.getMapeos() != null) {
            for (MapeoResultadoDto originalMapeo : original.getMapeos()) {
                MapeoResultadoDto mapeo = new MapeoResultadoDto();
                mapeo.setCodigoEstudiante(originalMapeo.getCodigoEstudiante());
                mapeo.setNombres(originalMapeo.getNombres());
                mapeo.setApellidoPaterno(originalMapeo.getApellidoPaterno());
                mapeo.setApellidoMaterno(originalMapeo.getApellidoMaterno());
                mapeo.setLetraVariante(originalMapeo.getLetraVariante());
                mapeo.setHashControl(originalMapeo.getHashControl());
                mapeo.setCuadernilloPdfPath(originalMapeo.getCuadernilloPdfPath());
                mapeos.add(mapeo);
            }
        }
        resumen.setMapeos(mapeos);
        return resumen;
    }

    private GeneracionColaItemDto mapearTareaCola(GeneracionTypstResultadoDto estado) {
        GeneracionColaItemDto item = new GeneracionColaItemDto();
        item.setJobId(estado.getJobId());
        item.setRolExamenId(estado.getRolExamenId());
        item.setEstado(estado.getEstado());
        item.setMensaje(estado.getMensaje());
        item.setVariantesSolicitadas(estado.getVariantes() == null ? 0 : estado.getVariantes().size());
        item.setVariantesGeneradas(estado.getVariantes() == null ? 0 : estado.getVariantes().size());
        return item;
    }

    private int contarMensajesPendientes() {
        try {
            Integer cantidad = rabbitTemplate.execute(channel ->
                    channel.queueDeclarePassive(RabbitMQConfig.QUEUE_GENERACION_TYPST).getMessageCount());
            return cantidad == null ? 0 : cantidad;
        } catch (Exception e) {
            log.warn("No se pudo consultar la profundidad de la cola de generación", e);
            return -1;
        }
    }

    @Transactional
    public void persistirResultado(GeneracionTypstResultadoDto resultado) {
        String rolExamenId = resultado.getRolExamenId();
        log.info("Persistiendo resultado de generacion Typst para rol {}", rolExamenId);

        boolean esRezagados = Boolean.TRUE.equals(resultado.getModoRezagados());

        if (!esRezagados) {
            // 1. Borrar salas virtuales previas para evitar violaciones de clave foránea
            if (salaRepository != null) {
                List<SalaExamenVirtual> salasPrevias = salaRepository.findByRolExamenIdOrderByCreadoEnDesc(rolExamenId);
                if (!salasPrevias.isEmpty()) {
                    salaRepository.deleteAll(salasPrevias);
                }
            }

            // 2. Borrar mapeos primero (FK a variantes) y luego variantes previas
            mapeoRepository.deleteByRolExamenId(rolExamenId);
            varianteRepository.deleteByRolExamenId(rolExamenId);
        }

        RolExamen rol = rolRepository.findById(rolExamenId)
                .orElseThrow(() -> new RuntimeException("Rol de examen no encontrado: " + rolExamenId));

        ConfiguracionEvaluacionesDto configGlobal = configuracionEvaluacionesService.obtener();
        ConfiguracionParcialDto configParcial = null;
        if (configGlobal != null && configGlobal.getEstructuraPreguntas() != null) {
            String clave = rol.getTipoParcial() == null ? "1P" : rol.getTipoParcial().name();
            if (clave.contains("FINAL")) clave = "FINAL";
            else if (clave.contains("SEGUNDA") || clave.contains("2DA")) clave = "2DA_INSTANCIA";
            else if (clave.contains("SEGUNDO") || clave.contains("2P")) clave = "2P";
            else clave = "1P";
            configParcial = configGlobal.getEstructuraPreguntas().get(clave);
        }
        boolean esFinal = rol.getTipoParcial() == TipoParcial.FINAL;
        boolean esSegundaInstancia = rol.getTipoParcial() == TipoParcial.SEGUNDA_INSTANCIA;
        int defTotal = esFinal ? 60 : (esSegundaInstancia ? 51 : 30);
        int defFacil = esFinal ? 15 : (esSegundaInstancia ? 10 : 7);
        int defMedio = esFinal ? 30 : (esSegundaInstancia ? 26 : 16);
        int defDificil = esFinal ? 15 : (esSegundaInstancia ? 15 : 7);
        int cuotaFacilDefecto = configParcial != null && configParcial.getFacil() != null ? configParcial.getFacil() : defFacil;
        int cuotaMedioDefecto = configParcial != null && configParcial.getMedio() != null ? configParcial.getMedio() : defMedio;
        int cuotaDificilDefecto = configParcial != null && configParcial.getDificil() != null ? configParcial.getDificil() : defDificil;
        int totalEsperadoDefecto = configParcial != null && configParcial.getTotalPreguntas() != null ? configParcial.getTotalPreguntas() : defTotal;

        // 2. Insertar nuevas variantes
        List<VarianteResultadoDto> variantesDto = resultado.getVariantes() != null ? resultado.getVariantes() : List.of();
        for (VarianteResultadoDto dto : variantesDto) {
            String letra = dto.getLetra();
            String varianteId = String.format("VAR-%s-%s", rolExamenId, letra);
            ExamenVariante variante = new ExamenVariante();
            variante.setId(varianteId);
            variante.setRolExamenId(rolExamenId);
            variante.setLetraVariante(letra);
            variante.setNombreVariante("TIPO " + letra);
            variante.setSemillaPermutacion(dto.getSemilla() != null ? dto.getSemilla() : 0);
            variante.setTotalPreguntas(dto.getTotalPreguntas() != null ? dto.getTotalPreguntas() : totalEsperadoDefecto);
            variante.setCuotaFaciles(dto.getCuotaFaciles() != null ? dto.getCuotaFaciles() : cuotaFacilDefecto);
            variante.setCuotaMedias(dto.getCuotaMedias() != null ? dto.getCuotaMedias() : cuotaMedioDefecto);
            variante.setCuotaDificiles(dto.getCuotaDificiles() != null ? dto.getCuotaDificiles() : cuotaDificilDefecto);
            variante.setPatronClavesJson(null);
            variante.setOrdenReactivosIdsJson(null);
            variante.setContenidoVirtualJson(null);
            variante.setContenidoSeguroCifrado(dto.getContenidoCifrado());
            variante.setContenidoSeguroNonce(dto.getContenidoNonce());
            variante.setContenidoSeguroDekEnvuelta(dto.getContenidoDekEnvuelta());
            variante.setContenidoSeguroKekReferencia(dto.getContenidoKekReferencia());
            variante.setContenidoSeguroKekVersion(dto.getContenidoKekVersion());
            variante.setContenidoSeguroAlgoritmo(dto.getContenidoAlgoritmo());
            variante.setArchivoTypstPath(dto.getArchivoTypstPath());
            variante.setArchivoPdfPath(dto.getArchivoPdfPath());
            variante.setArchivoRemarkXlsxPath(dto.getArchivoRemarkXlsxPath());
            varianteRepository.save(variante);
        }

        // 3. Insertar nuevos mapeos estudiante-variante

        String groupIdOficial = rol.getSeaGroupId() != null && !rol.getSeaGroupId().isBlank()
                ? rol.getSeaGroupId() : rol.getGrupo();
        Map<String, StudentItemDto> gatewayStudentsMap = Collections.emptyMap();
        try {
            List<StudentItemDto> gatewayStudents = unitepcGatewayClient.getStudentsByGroup(groupIdOficial);
            if (gatewayStudents != null) {
                gatewayStudentsMap = gatewayStudents.stream()
                        .filter(s -> s.getStudentCode() != null)
                        .collect(Collectors.toMap(StudentItemDto::getStudentCode, s -> s, (a, b) -> a));
            }
        } catch (Exception ex) {
            log.warn("No se pudo obtener información de toma de grupos del Gateway para el rol {}: {}", rolExamenId, ex.getMessage());
        }

        Map<String, String> pdfPorLetra = new HashMap<>();
        for (VarianteResultadoDto vDto : variantesDto) {
            if (vDto.getLetra() != null && vDto.getArchivoPdfPath() != null && !vDto.getArchivoPdfPath().isBlank()) {
                pdfPorLetra.put(vDto.getLetra().trim().toUpperCase(), vDto.getArchivoPdfPath());
            }
        }

        boolean esTandaRezagadoFinal = esRezagados
                && resultado.getJobId() != null
                && resultado.getJobId().startsWith("REZ-");
        String rezagadoUsuario = (resultado.getSolicitadoPor() != null && !resultado.getSolicitadoPor().isBlank())
                ? resultado.getSolicitadoPor().trim()
                : "SISTEMA";
        LocalDateTime ahoraRezagado = LocalDateTime.now();

        Set<String> codigosRezagadosGenerados = new HashSet<>();
        List<MapeoResultadoDto> mapeosDto = resultado.getMapeos() != null ? resultado.getMapeos() : List.of();
        for (MapeoResultadoDto dto : mapeosDto) {
            if (dto.getCodigoEstudiante() == null || dto.getCodigoEstudiante().isBlank()
                    || dto.getNombres() == null || dto.getNombres().isBlank()) {
                throw new IllegalStateException(
                        "El resultado de generación contiene un estudiante sin código o nombre oficial");
            }
            String letra = dto.getLetraVariante();
            String varianteId = String.format("VAR-%s-%s", rolExamenId, letra);
            MapeoEstudianteVariante mapeo = esRezagados
                    ? mapeoRepository.findByRolExamenIdAndCodigoEstudiante(rolExamenId, dto.getCodigoEstudiante())
                        .orElseGet(MapeoEstudianteVariante::new)
                    : new MapeoEstudianteVariante();
            mapeo.setRolExamenId(rolExamenId);
            mapeo.setVarianteId(varianteId);
            mapeo.setCodigoEstudiante(dto.getCodigoEstudiante());
            mapeo.setNombres(dto.getNombres().trim());
            // El Gateway entrega el nombre completo oficial; no inventar apellidos
            // cuando la fuente no los separa en campos independientes.
            mapeo.setApellidoPaterno(valorODefault(dto.getApellidoPaterno(), ""));
            mapeo.setApellidoMaterno(valorODefault(dto.getApellidoMaterno(), ""));
            mapeo.setLetraVariante(letra);
            mapeo.setHashControlSeguridad(dto.getHashControl());
            String pdfEstudiante = dto.getCuadernilloPdfPath();
            if ((pdfEstudiante == null || pdfEstudiante.isBlank()) && letra != null) {
                pdfEstudiante = pdfPorLetra.get(letra.trim().toUpperCase());
            }
            mapeo.setCuadernilloIndividualPdf(pdfEstudiante);
            mapeo.setEstadoAsistencia("PRESENTE");
            if (esTandaRezagadoFinal) {
                mapeo.setEsRezagado(true);
                mapeo.setFechaGeneracionRezagado(ahoraRezagado);
                mapeo.setRezagadoGeneradoPor(rezagadoUsuario);
                mapeo.setJobRezagadoId(resultado.getJobId());
                codigosRezagadosGenerados.add(dto.getCodigoEstudiante().trim());
            }

            StudentItemDto gwEst = gatewayStudentsMap.get(dto.getCodigoEstudiante().trim());
            if (gwEst != null) {
                mapeo.setSeaEnrollCreatedAt(gwEst.getEnrollCreatedAt());
                mapeo.setSeaEnrollUpdatedAt(gwEst.getEnrollUpdatedAt());
            }

            mapeoRepository.save(mapeo);
        }

        if (esTandaRezagadoFinal && reprogramacionAgendaSyncService != null && !codigosRezagadosGenerados.isEmpty()) {
            reprogramacionAgendaSyncService.marcarComoGeneradas(rolExamenId, codigosRezagadosGenerados, resultado.getJobId());
        }

        // 4. Actualizar contadores del rol
        if (esRezagados) {
            rol.setVariantesGeneradasCount(varianteRepository.findByRolExamenId(rolExamenId).size());
            rol.setEstudiantesInscritosCount(mapeoRepository.findByRolExamenId(rolExamenId).size());
        } else {
            rol.setVariantesGeneradasCount(variantesDto.size());
            rol.setEstudiantesInscritosCount(mapeosDto.size());
        }
        rolRepository.save(rol);

        // 5. Transicionar a GENERADO usando la maquina de estados existente
        if (rol.getEstadoFlujo() == EstadoFlujo.VALIDADO) {
            TransicionEstadoRequestDto transicion = TransicionEstadoRequestDto.builder()
                    .nuevoEstado(EstadoFlujo.GENERADO)
                    .usuario("Sistema")
                    .ipOrigen("127.0.0.1")
                    .build();
            rolExamenService.transicionarEstado(rolExamenId, transicion);
            log.info("Rol {} transicionado a GENERADO", rolExamenId);
        } else {
            log.warn("Rol {} no se transiciono a GENERADO porque su estado actual es {}", rolExamenId, rol.getEstadoFlujo());
        }
    }

    private String valorODefault(String valor, String defaultValue) {
        return valor != null && !valor.isBlank() ? valor : defaultValue;
    }
}
