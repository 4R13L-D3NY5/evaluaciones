package com.xpertiflow.evaluaciones.application;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.core.type.TypeReference;
import com.xpertiflow.evaluaciones.api.dto.AjustarCalificacionOmrRequestDto;
import com.xpertiflow.evaluaciones.api.dto.AnulacionPreguntaOmrRequestDto;
import com.xpertiflow.evaluaciones.api.dto.AnulacionPreguntaOmrResponseDto;
import com.xpertiflow.evaluaciones.api.dto.CalificacionOmrResponseDto;
import com.xpertiflow.evaluaciones.api.dto.ConfiguracionOmrDto;
import com.xpertiflow.evaluaciones.api.dto.DetalleRespuestaOmrDto;
import com.xpertiflow.evaluaciones.api.dto.PatronCalificadoResponseDto;
import com.xpertiflow.evaluaciones.config.AppProperties;
import com.xpertiflow.evaluaciones.domain.entity.CalificacionOmr;
import com.xpertiflow.evaluaciones.domain.entity.AuditoriaEvaluacion;
import com.xpertiflow.evaluaciones.domain.entity.AnulacionPreguntaOmr;
import com.xpertiflow.evaluaciones.domain.entity.ConfiguracionOmr;
import com.xpertiflow.evaluaciones.domain.entity.ExamenVariante;
import com.xpertiflow.evaluaciones.domain.entity.LoteCartillasOmr;
import com.xpertiflow.evaluaciones.domain.entity.MapeoEstudianteVariante;
import com.xpertiflow.evaluaciones.domain.entity.RolExamen;
import com.xpertiflow.evaluaciones.domain.enums.ModalidadExamen;
import com.xpertiflow.evaluaciones.domain.repository.CalificacionOmrRepository;
import com.xpertiflow.evaluaciones.domain.repository.AuditoriaEvaluacionRepository;
import com.xpertiflow.evaluaciones.domain.repository.AnulacionPreguntaOmrRepository;
import com.xpertiflow.evaluaciones.domain.repository.ConfiguracionOmrRepository;
import com.xpertiflow.evaluaciones.domain.repository.ExamenVarianteRepository;
import com.xpertiflow.evaluaciones.domain.repository.LoteCartillasOmrRepository;
import com.xpertiflow.evaluaciones.domain.repository.MapeoEstudianteVarianteRepository;
import com.xpertiflow.evaluaciones.domain.repository.RolExamenRepository;
import com.xpertiflow.evaluaciones.security.BancoCifradoService;
import com.xpertiflow.evaluaciones.security.BancoEncryptedPayload;
import lombok.RequiredArgsConstructor;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.HashSet;
import java.util.Set;
import java.util.function.Function;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.xpertiflow.evaluaciones.api.dto.CorregirClavePatronRequestDto;
import com.xpertiflow.evaluaciones.api.dto.CorregirClavePatronResponseDto;
import com.xpertiflow.evaluaciones.api.dto.EstudianteNominaOmrDto;
import com.xpertiflow.evaluaciones.api.dto.RecalificarOmrRequestDto;
import com.xpertiflow.evaluaciones.api.dto.ReprogramacionOmrRequestDto;
import com.xpertiflow.evaluaciones.api.dto.VarianteVinculadaDto;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Service
@RequiredArgsConstructor
public class OmrProcesamientoService {
    private final RabbitTemplate rabbitTemplate;
    private final ObjectMapper objectMapper;
    private final AppProperties appProperties;
    private final CalificacionOmrRepository calificacionRepository;
    private final AuditoriaEvaluacionRepository auditoriaRepository;
    private final AnulacionPreguntaOmrRepository anulacionRepository;
    private final ConfiguracionOmrRepository configuracionRepository;
    private final MapeoEstudianteVarianteRepository mapeoRepository;
    private final ExamenVarianteRepository varianteRepository;
    private final RolExamenRepository rolExamenRepository;
    private final LoteCartillasOmrRepository loteCartillasRepository;
    private final BancoCifradoService cifradoService;
    private final PatronOmrPdfService patronOmrPdfService;
    private final PoliticaTiempoEvaluacionesService politicaTiempoEvaluacionesService;
    private final ReprogramacionAgendaSyncService reprogramacionAgendaSyncService;
    private final Map<String, JsonNode> resultados = new ConcurrentHashMap<>();

    public JsonNode solicitar(String rolExamenId, MultipartFile archivo) {
        return solicitar(rolExamenId, archivo, "CALIFICACION", null, false, false, null, null);
    }

    public JsonNode solicitar(String rolExamenId, MultipartFile archivo, String impresora) {
        return solicitar(rolExamenId, archivo, "CALIFICACION", impresora, false, false, null, null);
    }

    public JsonNode solicitar(String rolExamenId, MultipartFile archivo, String impresora, boolean permitirCantidadDiferente) {
        return solicitar(rolExamenId, archivo, "CALIFICACION", impresora, permitirCantidadDiferente, false, null, null);
    }

    public JsonNode solicitar(String rolExamenId,
                              MultipartFile archivo,
                              String impresora,
                              boolean permitirCantidadDiferente,
                              boolean reemplazarPrevias,
                              Authentication authentication,
                              String ipOrigen) {
        return solicitar(rolExamenId, archivo, "CALIFICACION", impresora, permitirCantidadDiferente,
                reemplazarPrevias, authentication, ipOrigen);
    }

    public JsonNode solicitarLecturaConciliacion(String rolExamenId, MultipartFile archivo) {
        return solicitar(rolExamenId, archivo, "LECTURA_CONCILIACION", null, false, false, null, null);
    }

    public JsonNode solicitarLecturaConciliacion(String rolExamenId, MultipartFile archivo, String impresora) {
        return solicitar(rolExamenId, archivo, "LECTURA_CONCILIACION", impresora, false, false, null, null);
    }

    private JsonNode solicitar(String rolExamenId, MultipartFile archivo, String modo, String impresora,
                               boolean permitirCantidadDiferente,
                               boolean reemplazarPrevias,
                               Authentication authentication,
                               String ipOrigen) {
        if (archivo == null || archivo.isEmpty()) {
            throw new IllegalArgumentException("Debe seleccionar un PDF o imagen escaneada.");
        }
        validarCantidadPaginas(rolExamenId, archivo, permitirCantidadDiferente);
        String jobId = "OMR-" + UUID.randomUUID();
        String original = archivo.getOriginalFilename() == null ? "" : archivo.getOriginalFilename().toLowerCase(Locale.ROOT);
        String extension = original.endsWith(".pdf") ? ".pdf" : original.endsWith(".jpg") || original.endsWith(".jpeg") ? ".jpg" : ".png";
        Path destino = Path.of(appProperties.getStorage().getBasePath(), "omr", rolExamenId, "entrada", jobId + extension);
        try {
            Files.createDirectories(destino.getParent());
            archivo.transferTo(destino);
            RolExamen rol = rolExamenRepository.findById(rolExamenId)
                    .orElseThrow(() -> new IllegalArgumentException("Rol de examen no encontrado: " + rolExamenId));

            if (reemplazarPrevias && "CALIFICACION".equals(modo)) {
                limpiarCalificacionesPreviasNoSincronizadas(rol, authentication, ipOrigen);
            }

            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("jobId", jobId);
            payload.put("rolExamenId", rolExamenId);
            payload.put("archivoPath", destino.toString());
            payload.put("modo", modo);
            payload.put("campus", rol.getCampus() == null ? "" : rol.getCampus().trim());
            payload.put("impresora", impresora == null ? "" : impresora.trim());
            JsonNode solicitud = objectMapper.valueToTree(payload);
            rabbitTemplate.convertAndSend("evaluaciones.omr.procesar", solicitud.toString());
            JsonNode aceptado = objectMapper.createObjectNode().put("jobId", jobId).put("estado", "EN_COLA");
            resultados.put(jobId, aceptado);
            return aceptado;
        } catch (IOException exception) {
            throw new IllegalStateException("No se pudo guardar el escaneo OMR", exception);
        }
    }

    private void validarCantidadPaginas(String rolExamenId, MultipartFile archivo, boolean permitirCantidadDiferente) {
        RolExamen rol = rolExamenRepository.findById(rolExamenId)
                .orElseThrow(() -> new IllegalArgumentException("Rol de examen no encontrado: " + rolExamenId));
        if (rol.getModalidad() != ModalidadExamen.PRESENCIAL_CARTILLA) {
            throw new IllegalArgumentException("El procesamiento OMR solo corresponde a exámenes con cartilla.");
        }

        Set<Integer> cantidadesValidas = resolverCantidadesValidasCartillas(rolExamenId, rol);
        if (cantidadesValidas.isEmpty()) {
            throw new IllegalArgumentException("No se pudo determinar la cantidad de cartillas entregadas para este rol. Genere primero el lote de cartillas.");
        }

        int paginas = contarPaginas(archivo);
        if (permitirCantidadDiferente) {
            int maxEsperada = cantidadesValidas.stream().mapToInt(Integer::intValue).max().orElse(0);
            if (paginas < 1 || (maxEsperada > 0 && paginas > maxEsperada)) {
                throw new IllegalArgumentException(String.format(
                        "El escaneado contiene %d página%s, pero el máximo de cartillas generadas para este rol es %d.",
                        paginas, paginas == 1 ? "" : "s", maxEsperada));
            }
            return;
        }
        if (!cantidadesValidas.contains(paginas)) {
            int esperada = cantidadesValidas.iterator().next();
            throw new IllegalArgumentException(String.format(
                    "El escaneado contiene %d página%s, pero el rol tiene %d cartilla%s generada%s para los exámenes oficiales en la base de datos. Verifique que corresponda al mismo grupo y vuelva a cargar el archivo.",
                    paginas, paginas == 1 ? "" : "s", esperada, esperada == 1 ? "" : "s", esperada == 1 ? "" : "s"));
        }
    }

    private Set<Integer> resolverCantidadesValidasCartillas(String rolExamenId, RolExamen rol) {
        Set<Integer> validas = new java.util.LinkedHashSet<>();

        // 1. PRIORIDAD ABSOLUTA: Exámenes generados guardados en la base de datos (sea_mapeo_estudiantes_variantes)
        List<MapeoEstudianteVariante> mapeos = mapeoRepository.findByRolExamenId(rolExamenId);
        if (mapeos != null && !mapeos.isEmpty()) {
            // A. Estudiantes con examen formalmente generado (cuadernillo oficial o individual generado)
            long conExamenGenerado = mapeos.stream()
                    .filter(m -> m.getCuadernilloIndividualPdf() != null && !m.getCuadernilloIndividualPdf().isBlank())
                    .count();
            if (conExamenGenerado > 0) {
                validas.add((int) conExamenGenerado);
            }

            // B. Conteo de lote inicial oficial si contiene la convención de nombre oficial
            long conOficial = mapeos.stream()
                    .filter(m -> m.getCuadernilloIndividualPdf() != null
                            && m.getCuadernilloIndividualPdf().contains("_Examenes_Oficiales"))
                    .count();
            if (conOficial > 0) {
                validas.add((int) conOficial);
            }

            // C. Si por compatibilidad histórica no tenían guardada la ruta del PDF, usar los mapeos asignados
            if (validas.isEmpty()) {
                validas.add(mapeos.size());
            }
        }

        // 2. Si aún no hay exámenes generados en mapeo, recurrir al lote formal de cartillas OMR
        if (validas.isEmpty()) {
            loteCartillasRepository.findFirstByRolExamenIdOrderByGeneradoEnDesc(rolExamenId)
                    .map(LoteCartillasOmr::getTotalCartillas)
                    .filter(total -> total != null && total > 0)
                    .ifPresent(validas::add);
        }

        // 3. Auditoría de impresión de marcas OMR
        if (validas.isEmpty()) {
            auditoriaRepository.findFirstByRolExamenIdAndAccionOrderByFechaEventoDesc(rolExamenId, "IMPRESION_MARCAS_OMR")
                    .ifPresent(aud -> {
                        Integer cant = extraerCantidadAuditoria(aud.getDetallesJson());
                        if (cant != null && cant > 0) validas.add(cant);
                    });
        }

        // 4. Si aún no hay cantidades registradas, usar el conteo de inscritos del rol
        if (validas.isEmpty()) {
            int inscritos = rol.getEstudiantesInscritosCount() == null ? 0 : rol.getEstudiantesInscritosCount();
            if (inscritos > 0) {
                validas.add(inscritos);
            }
        }

        return validas;
    }

    private Integer extraerCantidadAuditoria(String detallesJson) {
        if (detallesJson == null || detallesJson.isBlank()) return null;
        try {
            JsonNode node = objectMapper.readTree(detallesJson);
            if (node.has("cantidad") && !node.get("cantidad").isNull()) {
                return node.get("cantidad").asInt();
            }
        } catch (Exception ignored) {}
        return null;
    }

    private int contarPaginas(MultipartFile archivo) {
        String nombre = archivo.getOriginalFilename() == null ? "" : archivo.getOriginalFilename().toLowerCase(Locale.ROOT);
        if (!nombre.endsWith(".pdf") && !"application/pdf".equalsIgnoreCase(archivo.getContentType())) {
            return 1;
        }
        try (PDDocument documento = PDDocument.load(archivo.getInputStream())) {
            return documento.getNumberOfPages();
        } catch (IOException | RuntimeException exception) {
            throw new IllegalArgumentException("No se pudo leer el PDF escaneado para validar sus páginas. Verifique que el archivo no esté dañado.", exception);
        }
    }

    public JsonNode consultar(String jobId) {
        return resultados.getOrDefault(jobId, objectMapper.createObjectNode().put("jobId", jobId).put("estado", "NO_ENCONTRADO"));
    }

    @Transactional(readOnly = true)
    public List<CalificacionOmrResponseDto> listarCalificaciones(String rolExamenId) {
        List<MapeoEstudianteVariante> mapeos = mapeoRepository.findByRolExamenId(rolExamenId);
        List<CalificacionOmr> calificaciones = calificacionRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolExamenId);

        Map<String, CalificacionOmr> calificacionesMap = calificaciones.stream()
                .filter(c -> c.getCodigoEstudiante() != null)
                .collect(Collectors.toMap(c -> c.getCodigoEstudiante().trim(), Function.identity(), (c1, c2) -> c1));

        if (mapeos == null || mapeos.isEmpty()) {
            return calificaciones.stream().map(this::mapearCalificacion).toList();
        }

        List<CalificacionOmrResponseDto> resultado = new ArrayList<>();
        Set<String> codigosProcesados = new HashSet<>();

        List<MapeoEstudianteVariante> ordenados = mapeos.stream()
                .sorted(Comparator.comparing((MapeoEstudianteVariante m) -> nombreCompleto(m).toLowerCase(Locale.ROOT)))
                .toList();

        for (MapeoEstudianteVariante m : ordenados) {
            String codigo = m.getCodigoEstudiante() != null ? m.getCodigoEstudiante().trim() : "";
            codigosProcesados.add(codigo);
            CalificacionOmr cal = calificacionesMap.get(codigo);
            if (cal != null) {
                resultado.add(mapearCalificacion(cal));
            } else {
                CalificacionOmrResponseDto dto = new CalificacionOmrResponseDto();
                dto.setId(null);
                dto.setRolExamenId(rolExamenId);
                dto.setCodigoEstudiante(codigo);
                dto.setEstudianteNombreCompleto(nombreCompleto(m));
                dto.setLetraVariante(m.getLetraVariante());
                dto.setTotalReactivos(30);
                dto.setAciertos(null);
                dto.setFallos(null);
                dto.setBlancos(null);
                dto.setDoblesMarcas(null);
                dto.setNotaSobre60(null);
                dto.setNotaSobre100(null);
                dto.setEstadoCalificacion("SIN_CALIFICACION");
                dto.setEsReprogramado(false);
                dto.setSincronizadoSea(false);
                dto.setFechaSincronizacionSea(null);
                dto.setSincronizadoSeaPor(null);
                resultado.add(dto);
            }
        }

        for (CalificacionOmr cal : calificaciones) {
            if (!codigosProcesados.contains(cal.getCodigoEstudiante().trim())) {
                resultado.add(mapearCalificacion(cal));
            }
        }

        return resultado;
    }

    @Transactional(readOnly = true)
    public List<AnulacionPreguntaOmrResponseDto> listarAnulaciones(String rolExamenId) {
        if (!rolExamenRepository.existsById(rolExamenId)) {
            throw new IllegalArgumentException("Rol de examen no encontrado: " + rolExamenId);
        }
        return anulacionRepository.findByRolExamenIdAndActivoTrueOrderByLetraVarianteAscNumeroPreguntaAsc(rolExamenId)
                .stream()
                .map(this::mapearAnulacion)
                .toList();
    }

    @Transactional
    public AnulacionPreguntaOmrResponseDto anularPregunta(String rolExamenId,
                                                          AnulacionPreguntaOmrRequestDto request,
                                                          Authentication authentication,
                                                          String ipOrigen) {
        RolExamen rol = buscarRolParaAnulacion(rolExamenId);
        String varianteSolicitada = texto(request.getLetraVariante()).toUpperCase(Locale.ROOT);
        Integer numeroPregunta = request.getNumeroPregunta();
        if (varianteSolicitada.isBlank() || numeroPregunta == null) {
            throw new IllegalArgumentException("Debe indicar la variante y el número de pregunta.");
        }

        ExamenVariante variante = varianteRepository.findByRolExamenIdAndLetraVariante(rolExamenId, varianteSolicitada)
                .orElseThrow(() -> new IllegalArgumentException("La variante " + varianteSolicitada + " no pertenece a esta evaluación."));
        Map<String, String> patron = leerPatron(variante);
        if (!patron.containsKey(String.valueOf(numeroPregunta))) {
            throw new IllegalArgumentException("La pregunta " + numeroPregunta + " no existe en el patrón de la variante " + varianteSolicitada + ".");
        }

        String motivo = texto(request.getMotivo());
        if (motivo.length() < 5) {
            throw new IllegalArgumentException("El motivo de anulación es obligatorio.");
        }
        AnulacionPreguntaOmr anulacion = anulacionRepository
                .findFirstByRolExamenIdAndLetraVarianteAndNumeroPreguntaOrderByIdDesc(
                        rolExamenId, varianteSolicitada, numeroPregunta)
                .orElseGet(AnulacionPreguntaOmr::new);
        if (anulacion.getId() != null && anulacion.isActivo()) {
            throw new IllegalArgumentException("La pregunta " + numeroPregunta + " de la variante " + varianteSolicitada + " ya está anulada.");
        }
        anulacion.setRolExamenId(rolExamenId);
        anulacion.setLetraVariante(varianteSolicitada);
        anulacion.setNumeroPregunta(numeroPregunta);
        anulacion.setMotivo(motivo);
        anulacion.setAnuladoPor(usuarioValido(authentication == null ? null : authentication.getName()));
        anulacion.setActivo(true);
        AnulacionPreguntaOmr guardada = anulacionRepository.save(anulacion);
        recalcularCalificacionesDeVariante(rolExamenId, varianteSolicitada);
        registrarAuditoriaAnulacion(rol, "PREGUNTA_OMR_ANULADA", authentication, ipOrigen,
                varianteSolicitada, numeroPregunta, motivo);

        AnulacionPreguntaOmrResponseDto responseDto = mapearAnulacion(guardada);

        // Propagación automática a variantes vinculadas si está solicitado
        if (request.isPropagarVariantes()) {
            List<AnulacionPreguntaOmrResponseDto> propagadas = new ArrayList<>();
            VarianteVinculadaDto.ResumenVariantesVinculadasDto resumen = consultarVariantesVinculadas(rolExamenId, varianteSolicitada, numeroPregunta);
            responseDto.setReactivoId(resumen.getReactivoId());
            responseDto.setNumeroBanco(resumen.getNumeroBanco());

            String usuario = usuarioValido(authentication == null ? null : authentication.getName());
            for (VarianteVinculadaDto vinc : resumen.getVariantesVinculadas()) {
                if (vinc.isAnulada()) continue;
                AnulacionPreguntaOmr anProp = anulacionRepository
                        .findFirstByRolExamenIdAndLetraVarianteAndNumeroPreguntaOrderByIdDesc(
                                rolExamenId, vinc.getLetraVariante(), vinc.getNumeroPregunta())
                        .orElseGet(AnulacionPreguntaOmr::new);
                anProp.setRolExamenId(rolExamenId);
                anProp.setLetraVariante(vinc.getLetraVariante());
                anProp.setNumeroPregunta(vinc.getNumeroPregunta());
                anProp.setMotivo(motivo + " (Propagación automática desde Variante " + varianteSolicitada + ")");
                anProp.setAnuladoPor(usuario);
                anProp.setActivo(true);
                AnulacionPreguntaOmr anGuardada = anulacionRepository.save(anProp);
                recalcularCalificacionesDeVariante(rolExamenId, vinc.getLetraVariante());
                registrarAuditoriaAnulacion(rol, "PREGUNTA_OMR_ANULADA_PROPAGADA", authentication, ipOrigen,
                        vinc.getLetraVariante(), vinc.getNumeroPregunta(), anProp.getMotivo());
                propagadas.add(mapearAnulacion(anGuardada));
            }
            responseDto.setAnulacionesPropagadas(propagadas);
        }

        return responseDto;
    }

    @Transactional
    public void reactivarPregunta(String rolExamenId,
                                  String letraVariante,
                                  Integer numeroPregunta,
                                  Authentication authentication,
                                  String ipOrigen) {
        RolExamen rol = buscarRolParaAnulacion(rolExamenId);
        String varianteSolicitada = texto(letraVariante).toUpperCase(Locale.ROOT);
        AnulacionPreguntaOmr anulacion = anulacionRepository
                .findByRolExamenIdAndLetraVarianteAndNumeroPreguntaAndActivoTrue(
                        rolExamenId, varianteSolicitada, numeroPregunta)
                .orElseThrow(() -> new IllegalArgumentException("No existe una anulación activa para esa pregunta."));
        anulacion.setActivo(false);
        anulacionRepository.save(anulacion);
        recalcularCalificacionesDeVariante(rolExamenId, varianteSolicitada);
        registrarAuditoriaAnulacion(rol, "PREGUNTA_OMR_REACTIVADA", authentication, ipOrigen,
                varianteSolicitada, numeroPregunta, "La pregunta volvió a participar en la calificación.");
    }

    private RolExamen buscarRolParaAnulacion(String rolExamenId) {
        RolExamen rol = rolExamenRepository.findById(rolExamenId)
                .orElseThrow(() -> new IllegalArgumentException("Rol de examen no encontrado: " + rolExamenId));
        if (rol.getEstadoFlujo() == null || !Set.of("DEVUELTO", "PENDIENTE_NOTAS", "CALIFICADO", "CONFIRMADO").contains(rol.getEstadoFlujo().name())) {
            throw new IllegalStateException("Esta operación solo aplica a evaluaciones devueltas, pendientes de notas, calificadas o confirmadas.");
        }
        if (rol.getModalidad() != ModalidadExamen.PRESENCIAL_CARTILLA) {
            throw new IllegalStateException("La anulación por pregunta solo aplica a evaluaciones calificadas con cartilla OMR.");
        }
        return rol;
    }

    private void recalcularCalificacionesDeVariante(String rolExamenId, String letraVariante) {
        ExamenVariante variante = varianteRepository.findByRolExamenIdAndLetraVariante(rolExamenId, letraVariante)
                .orElseThrow(() -> new IllegalArgumentException("La variante no pertenece a esta evaluación."));
        Map<String, String> patron = leerPatron(variante);
        Set<Integer> anuladas = preguntasAnuladas(rolExamenId, letraVariante);
        calificacionRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolExamenId).stream()
                .filter(calificacion -> letraVariante.equalsIgnoreCase(calificacion.getLetraVariante()))
                .filter(calificacion -> !Boolean.TRUE.equals(calificacion.getEsReprogramado()))
                .forEach(calificacion -> {
                    Map<String, String> respuestas = leerRespuestasGuardadas(calificacion.getRespuestasDetectadasJson());
                    aplicarMetricas(calificacion, patron, respuestas, anuladas);
                    calificacionRepository.save(calificacion);
                });
    }

    private void aplicarMetricas(CalificacionOmr calificacion,
                                 Map<String, String> patron,
                                 Map<String, String> respuestas,
                                 Set<Integer> anuladas) {
        if (Boolean.TRUE.equals(calificacion.getEsReprogramado())) {
            return;
        }
        if ("ANULADO".equalsIgnoreCase(calificacion.getEstadoCalificacion())) {
            calificacion.setAciertos(0);
            calificacion.setFallos(0);
            calificacion.setBlancos(0);
            calificacion.setDoblesMarcas(0);
            calificacion.setNotaSobre60(BigDecimal.ZERO);
            calificacion.setNotaSobre100(BigDecimal.ZERO);
            return;
        }
        ResultadoCalificacion resultado = calcularMetricas(patron, respuestas, anuladas);
        calificacion.setTotalReactivos(resultado.total());
        calificacion.setAciertos(resultado.aciertos());
        calificacion.setFallos(resultado.fallos());
        calificacion.setBlancos(resultado.blancos());
        calificacion.setDoblesMarcas(resultado.dobles());
        calificacion.setNotaSobre60(resultado.notaSobre60());
        calificacion.setNotaSobre100(resultado.notaSobre100());
        calificacion.setEstadoCalificacion(resultado.notaSobre100().doubleValue() >= 51 ? "APROBADO" : "REPROBADO");
    }

    private ResultadoCalificacion calcularMetricas(Map<String, String> patron,
                                                   Map<String, String> respuestas,
                                                   Set<Integer> anuladas) {
        int base = patron.isEmpty() ? (respuestas.isEmpty() ? 30 : respuestas.size()) : patron.size();
        int total = Math.max(0, base - (int) anuladas.stream().filter(numero -> numero <= base).count());
        int aciertos = 0;
        int blancos = 0;
        int dobles = 0;
        for (int pregunta = 1; pregunta <= base; pregunta++) {
            if (anuladas.contains(pregunta)) continue;
            String respuesta = respuestas.getOrDefault(String.valueOf(pregunta), "");
            if (respuesta.isBlank()) {
                blancos++;
            } else if (respuesta.length() > 1) {
                dobles++;
            } else if (respuesta.equalsIgnoreCase(patron.getOrDefault(String.valueOf(pregunta), ""))) {
                aciertos++;
            }
        }
        int fallos = Math.max(0, total - aciertos - blancos);
        BigDecimal nota100 = total == 0 ? BigDecimal.ZERO
                : BigDecimal.valueOf(aciertos * 100.0 / total).setScale(2, java.math.RoundingMode.HALF_UP);
        BigDecimal nota60 = total == 0 ? BigDecimal.ZERO
                : BigDecimal.valueOf(aciertos * 60.0 / total).setScale(2, java.math.RoundingMode.HALF_UP);
        return new ResultadoCalificacion(total, aciertos, fallos, blancos, dobles, nota60, nota100);
    }

    private Set<Integer> preguntasAnuladas(String rolExamenId, String letraVariante) {
        return anulacionRepository.findByRolExamenIdAndLetraVarianteAndActivoTrueOrderByNumeroPreguntaAsc(
                        rolExamenId, letraVariante)
                .stream()
                .map(AnulacionPreguntaOmr::getNumeroPregunta)
                .collect(java.util.stream.Collectors.toSet());
    }

    private Map<String, String> leerRespuestasGuardadas(String respuestasJson) {
        if (respuestasJson == null || respuestasJson.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(respuestasJson, new TypeReference<LinkedHashMap<String, String>>() {});
        } catch (IOException exception) {
            throw new IllegalStateException("No se pudieron leer las respuestas guardadas del OMR.", exception);
        }
    }

    private void registrarAuditoriaAnulacion(RolExamen rol,
                                             String accion,
                                             Authentication authentication,
                                             String ipOrigen,
                                             String variante,
                                             Integer pregunta,
                                             String motivo) {
        String detalles = "{\"variante\":\"" + escaparJson(variante) + "\",\"pregunta\":" + pregunta
                + ",\"motivo\":\"" + escaparJson(motivo) + "\"}";
        auditoriaRepository.save(AuditoriaEvaluacion.builder()
                .rolExamen(rol)
                .etapaOrigen(rol.getEstadoFlujo().getValor())
                .etapaDestino(rol.getEstadoFlujo().getValor())
                .accion(accion)
                .usuario(usuarioValido(authentication == null ? null : authentication.getName()))
                .ipOrigen(ipOrigen == null || ipOrigen.isBlank() ? "127.0.0.1" : ipOrigen)
                .detallesJson(detalles)
                .build());
    }

    private String escaparJson(String valor) {
        return texto(valor).replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "\\r");
    }

    private AnulacionPreguntaOmrResponseDto mapearAnulacion(AnulacionPreguntaOmr anulacion) {
        AnulacionPreguntaOmrResponseDto dto = new AnulacionPreguntaOmrResponseDto();
        dto.setId(anulacion.getId());
        dto.setRolExamenId(anulacion.getRolExamenId());
        dto.setLetraVariante(anulacion.getLetraVariante());
        dto.setNumeroPregunta(anulacion.getNumeroPregunta());
        dto.setMotivo(anulacion.getMotivo());
        dto.setAnuladoPor(anulacion.getAnuladoPor());
        dto.setAnuladoEn(anulacion.getAnuladoEn());
        dto.setActivo(anulacion.isActivo());
        return dto;
    }

    @Transactional(readOnly = true)
    public VarianteVinculadaDto.ResumenVariantesVinculadasDto consultarVariantesVinculadas(
            String rolExamenId, String letraVariante, Integer numeroPregunta) {
        RolExamen rol = rolExamenRepository.findById(rolExamenId)
                .orElseThrow(() -> new IllegalArgumentException("Rol de examen no encontrado: " + rolExamenId));
        String varOrigen = texto(letraVariante).toUpperCase(Locale.ROOT);
        ExamenVariante varianteOrigen = varianteRepository.findByRolExamenIdAndLetraVariante(rolExamenId, varOrigen)
                .orElseThrow(() -> new IllegalArgumentException("Variante " + varOrigen + " no encontrada en este rol."));

        JsonNode contenidoOrigen = leerContenidoVariante(varianteOrigen);
        List<PatronCalificadoResponseDto.TrazabilidadPreguntaDto> trazabilidadOrigen = leerTrazabilidad(contenidoOrigen);
        Map<String, String> patronOrigen = leerPatron(contenidoOrigen);

        PatronCalificadoResponseDto.TrazabilidadPreguntaDto itemOrigen = trazabilidadOrigen.stream()
                .filter(t -> Objects.equals(t.getNumeroPresentado(), numeroPregunta))
                .findFirst()
                .orElse(null);

        String reactivoId = itemOrigen != null ? itemOrigen.getReactivoId() : null;
        Integer numeroBanco = itemOrigen != null ? itemOrigen.getNumeroBanco() : null;
        String claveOrigen = patronOrigen.getOrDefault(String.valueOf(numeroPregunta), "");
        boolean anuladaOrigen = anulacionRepository
                .findByRolExamenIdAndLetraVarianteAndNumeroPreguntaAndActivoTrue(rolExamenId, varOrigen, numeroPregunta)
                .isPresent();

        List<VarianteVinculadaDto> vinculadas = new ArrayList<>();
        if (reactivoId != null || numeroBanco != null) {
            List<ExamenVariante> todasVariantes = varianteRepository.findByRolExamenId(rolExamenId);
            for (ExamenVariante v : todasVariantes) {
                if (v.getLetraVariante().equalsIgnoreCase(varOrigen)) continue;
                JsonNode contV = leerContenidoVariante(v);
                List<PatronCalificadoResponseDto.TrazabilidadPreguntaDto> trazV = leerTrazabilidad(contV);
                Map<String, String> patronV = leerPatron(contV);

                for (PatronCalificadoResponseDto.TrazabilidadPreguntaDto t : trazV) {
                    boolean coincide = (reactivoId != null && reactivoId.equals(t.getReactivoId()))
                            || (numeroBanco != null && numeroBanco.equals(t.getNumeroBanco()));
                    if (coincide) {
                        boolean anuladaV = anulacionRepository
                                .findByRolExamenIdAndLetraVarianteAndNumeroPreguntaAndActivoTrue(
                                        rolExamenId, v.getLetraVariante(), t.getNumeroPresentado())
                                .isPresent();
                        vinculadas.add(VarianteVinculadaDto.builder()
                                .letraVariante(v.getLetraVariante())
                                .numeroPregunta(t.getNumeroPresentado())
                                .reactivoId(t.getReactivoId())
                                .numeroBanco(t.getNumeroBanco())
                                .respuestaCorrecta(patronV.getOrDefault(String.valueOf(t.getNumeroPresentado()), ""))
                                .anulada(anuladaV)
                                .build());
                    }
                }
            }
        }

        return VarianteVinculadaDto.ResumenVariantesVinculadasDto.builder()
                .rolExamenId(rolExamenId)
                .letraVarianteOrigen(varOrigen)
                .numeroPreguntaOrigen(numeroPregunta)
                .reactivoId(reactivoId)
                .numeroBanco(numeroBanco)
                .respuestaCorrecta(claveOrigen)
                .anulada(anuladaOrigen)
                .variantesVinculadas(vinculadas)
                .build();
    }

    @Transactional
    public CorregirClavePatronResponseDto corregirClavePatron(String rolExamenId,
                                                             CorregirClavePatronRequestDto request,
                                                             Authentication authentication,
                                                             String ipOrigen) {
        RolExamen rol = buscarRolParaAnulacion(rolExamenId);
        validarRolAjuste(authentication);

        String varOrigen = texto(request.getLetraVariante()).toUpperCase(Locale.ROOT);
        Integer numPregunta = request.getNumeroPregunta();
        String nuevaClave = texto(request.getNuevaClave()).toUpperCase(Locale.ROOT);
        String motivo = texto(request.getMotivo());

        if (numPregunta == null || numPregunta < 1) {
            throw new IllegalArgumentException("El número de pregunta es inválido.");
        }
        if (nuevaClave.isBlank()) {
            throw new IllegalArgumentException("La nueva clave es obligatoria.");
        }

        ExamenVariante variante = varianteRepository.findByRolExamenIdAndLetraVariante(rolExamenId, varOrigen)
                .orElseThrow(() -> new IllegalArgumentException("La variante " + varOrigen + " no pertenece a esta evaluación."));

        JsonNode contenidoOrigen = leerContenidoVariante(variante);
        Map<String, String> patronOrigen = leerPatron(contenidoOrigen);
        String claveAnterior = patronOrigen.getOrDefault(String.valueOf(numPregunta), "");

        List<String> detalles = new ArrayList<>();
        int variantesActualizadas = 0;
        int calificacionesRecalculadas = 0;

        // 1. Actualizar la variante de origen
        actualizarClaveEnVariante(variante, contenidoOrigen, numPregunta, nuevaClave);
        variantesActualizadas++;
        detalles.add("Variante " + varOrigen + ": Pregunta #" + numPregunta + " actualizada de '" + claveAnterior + "' a '" + nuevaClave + "'");
        recalcularCalificacionesDeVariante(rolExamenId, varOrigen);
        calificacionesRecalculadas += (int) calificacionRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolExamenId).stream()
                .filter(c -> varOrigen.equalsIgnoreCase(c.getLetraVariante()))
                .count();

        // 2. Si se solicitó propagación, buscar en las demás variantes
        if (request.isPropagarVariantes()) {
            VarianteVinculadaDto.ResumenVariantesVinculadasDto resumen = consultarVariantesVinculadas(rolExamenId, varOrigen, numPregunta);
            for (VarianteVinculadaDto vinc : resumen.getVariantesVinculadas()) {
                ExamenVariante vDestino = varianteRepository.findByRolExamenIdAndLetraVariante(rolExamenId, vinc.getLetraVariante())
                        .orElse(null);
                if (vDestino != null) {
                    JsonNode contDest = leerContenidoVariante(vDestino);
                    actualizarClaveEnVariante(vDestino, contDest, vinc.getNumeroPregunta(), nuevaClave);
                    variantesActualizadas++;
                    detalles.add("Variante " + vinc.getLetraVariante() + ": Pregunta #" + vinc.getNumeroPregunta() + " actualizada a '" + nuevaClave + "' (Propagada)");
                    recalcularCalificacionesDeVariante(rolExamenId, vinc.getLetraVariante());
                    calificacionesRecalculadas += (int) calificacionRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolExamenId).stream()
                            .filter(c -> vinc.getLetraVariante().equalsIgnoreCase(c.getLetraVariante()))
                            .count();
                }
            }
        }

        // 3. Registrar auditoría formal
        try {
            Map<String, Object> auditoriaData = new LinkedHashMap<>();
            auditoriaData.put("variante", varOrigen);
            auditoriaData.put("pregunta", numPregunta);
            auditoriaData.put("claveAnterior", claveAnterior);
            auditoriaData.put("nuevaClave", nuevaClave);
            auditoriaData.put("propagarVariantes", request.isPropagarVariantes());
            auditoriaData.put("motivo", motivo);
            auditoriaData.put("variantesActualizadas", variantesActualizadas);
            auditoriaData.put("calificacionesRecalculadas", calificacionesRecalculadas);
            auditoriaData.put("detalles", detalles);

            auditoriaRepository.save(AuditoriaEvaluacion.builder()
                    .rolExamen(rol)
                    .etapaOrigen(rol.getEstadoFlujo().getValor())
                    .etapaDestino(rol.getEstadoFlujo().getValor())
                    .accion("CLAVE_PATRON_OMR_CORREGIDA")
                    .usuario(usuarioValido(authentication == null ? null : authentication.getName()))
                    .ipOrigen(ipOrigen == null || ipOrigen.isBlank() ? "127.0.0.1" : ipOrigen)
                    .detallesJson(objectMapper.writeValueAsString(auditoriaData))
                    .build());
        } catch (IOException e) {
            log.error("No se pudo registrar la auditoría de corrección de clave OMR", e);
        }

        return CorregirClavePatronResponseDto.builder()
                .rolExamenId(rolExamenId)
                .letraVariante(varOrigen)
                .numeroPregunta(numPregunta)
                .claveAnterior(claveAnterior)
                .nuevaClave(nuevaClave)
                .propagada(request.isPropagarVariantes())
                .variantesActualizadas(variantesActualizadas)
                .calificacionesRecalculadas(calificacionesRecalculadas)
                .detalles(detalles)
                .build();
    }

    private void actualizarClaveEnVariante(ExamenVariante variante, JsonNode contenido, int numPregunta, String nuevaClave) {
        try {
            ObjectNode root = contenido.deepCopy();
            String patronJson = root.path("patronClavesJson").asText("{}");
            Map<String, String> patron = objectMapper.readValue(patronJson, new TypeReference<LinkedHashMap<String, String>>() {});
            patron.put(String.valueOf(numPregunta), nuevaClave);
            root.put("patronClavesJson", objectMapper.writeValueAsString(patron));

            List<PatronCalificadoResponseDto.TrazabilidadPreguntaDto> traz = leerTrazabilidad(root);
            for (PatronCalificadoResponseDto.TrazabilidadPreguntaDto t : traz) {
                if (Objects.equals(t.getNumeroPresentado(), numPregunta)) {
                    t.setRespuestaCorrectaVariante(nuevaClave);
                }
            }
            root.put("trazabilidadPreguntasJson", objectMapper.writeValueAsString(traz));

            String nuevoTexto = objectMapper.writeValueAsString(root);
            BancoEncryptedPayload nuevoPayload = cifradoService.cifrarTexto(
                    nuevoTexto, "variante:" + variante.getId() + ":rol:" + variante.getRolExamenId());

            variante.setContenidoSeguroCifrado(nuevoPayload.getCiphertext());
            variante.setContenidoSeguroNonce(nuevoPayload.getNonce());
            variante.setContenidoSeguroDekEnvuelta(nuevoPayload.getWrappedDataKey());
            variante.setContenidoSeguroKekReferencia(nuevoPayload.getKeyReference());
            variante.setContenidoSeguroKekVersion(nuevoPayload.getKeyVersion());
            variante.setContenidoSeguroAlgoritmo(nuevoPayload.getAlgorithm());
            varianteRepository.save(variante);
        } catch (IOException e) {
            throw new IllegalStateException("Error al actualizar la clave cifrada de la variante " + variante.getLetraVariante(), e);
        }
    }

    @Transactional
    public List<CalificacionOmrResponseDto> recalificarEvaluacion(String rolExamenId,
                                                                  RecalificarOmrRequestDto request,
                                                                  Authentication authentication,
                                                                  String ipOrigen) {
        validarRolAjuste(authentication);
        RolExamen rol = rolExamenRepository.findById(rolExamenId)
                .orElseThrow(() -> new IllegalArgumentException("Rol de examen no encontrado: " + rolExamenId));

        if (rol.getEstadoFlujo() == null || !Set.of("DEVUELTO", "PENDIENTE_NOTAS", "CALIFICADO", "CONFIRMADO").contains(rol.getEstadoFlujo().name())) {
            throw new IllegalStateException("Solo se puede recalificar una evaluación en devolución, calificación o confirmación.");
        }

        String motivo = texto(request.getMotivo());
        if (motivo.length() < 5) {
            throw new IllegalArgumentException("El motivo de recalificación es obligatorio (mínimo 5 caracteres).");
        }

        String usuario = usuarioValido(authentication == null ? null : authentication.getName());

        // Recalcular todas las variantes de esta evaluación
        List<ExamenVariante> variantes = varianteRepository.findByRolExamenId(rolExamenId);
        for (ExamenVariante v : variantes) {
            recalcularCalificacionesDeVariante(rolExamenId, v.getLetraVariante());
        }

        // Marcar en las calificaciones quién hizo la recalificación
        List<CalificacionOmr> calificaciones = calificacionRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolExamenId);
        for (CalificacionOmr c : calificaciones) {
            if (!Boolean.TRUE.equals(c.getEsReprogramado())) {
                c.setProcesadoPor(usuario + "_RECALIFICACION");
                calificacionRepository.save(c);
            }
        }

        // Registrar auditoría formal inmutable
        try {
            Map<String, Object> auditoriaData = new LinkedHashMap<>();
            auditoriaData.put("accion", "RECALIFICACION_OMR");
            auditoriaData.put("motivo", motivo);
            auditoriaData.put("totalEstudiantesRecalculados", calificaciones.size());
            auditoriaData.put("variantesRecalculadas", variantes.size());
            auditoriaData.put("fecha", LocalDateTime.now().toString());

            auditoriaRepository.save(AuditoriaEvaluacion.builder()
                    .rolExamen(rol)
                    .etapaOrigen(rol.getEstadoFlujo().getValor())
                    .etapaDestino(rol.getEstadoFlujo().getValor())
                    .accion("RECALIFICACION_OMR")
                    .usuario(usuario)
                    .ipOrigen(ipOrigen == null || ipOrigen.isBlank() ? "127.0.0.1" : ipOrigen)
                    .detallesJson(objectMapper.writeValueAsString(auditoriaData))
                    .build());
        } catch (IOException e) {
            log.error("Error al registrar auditoría de recalificación OMR", e);
        }

        return calificaciones.stream().map(this::mapearCalificacion).toList();
    }

    @Transactional
    public CalificacionOmrResponseDto anularExamenEstudiante(String rolExamenId,
                                                             String codigoEstudiante,
                                                             boolean anular,
                                                             String motivo,
                                                             Authentication authentication,
                                                             String ipOrigen) {
        validarRolAnulacionExamen(authentication);
        RolExamen rol = rolExamenRepository.findById(rolExamenId)
                .orElseThrow(() -> new IllegalArgumentException("Rol de examen no encontrado: " + rolExamenId));

        CalificacionOmr calificacion = calificacionRepository
                .findByRolExamenIdAndCodigoEstudiante(rolExamenId, codigoEstudiante)
                .orElseGet(() -> {
                    MapeoEstudianteVariante mapeo = mapeoRepository.findByRolExamenIdAndCodigoEstudiante(rolExamenId, codigoEstudiante)
                            .orElseThrow(() -> new IllegalArgumentException("Calificación o estudiante no encontrado para el código " + codigoEstudiante));
                    CalificacionOmr nueva = new CalificacionOmr();
                    nueva.setRolExamenId(rolExamenId);
                    nueva.setCodigoEstudiante(codigoEstudiante);
                    nueva.setEstudianteNombreCompleto(nombreCompleto(mapeo));
                    nueva.setLetraVariante(mapeo.getLetraVariante());
                    nueva.setTotalReactivos(30);
                    nueva.setRespuestasDetectadasJson("{}");
                    return nueva;
                });

        String usuario = usuarioValido(authentication == null ? null : authentication.getName());

        if (anular) {
            calificacion.setEstadoCalificacion("ANULADO");
            calificacion.setAciertos(0);
            calificacion.setFallos(0);
            calificacion.setBlancos(0);
            calificacion.setDoblesMarcas(0);
            calificacion.setNotaSobre60(BigDecimal.ZERO);
            calificacion.setNotaSobre100(BigDecimal.ZERO);
            calificacion.setProcesadoPor(usuario + "_ANULACION_EXAMEN");
            calificacionRepository.save(calificacion);

            registrarAuditoriaAnulacion(rol, "EXAMEN_ESTUDIANTE_ANULADO", authentication, ipOrigen,
                    calificacion.getLetraVariante(), null,
                    "Examen anulado para estudiante " + codigoEstudiante + " (" + calificacion.getEstudianteNombreCompleto() + "): " + motivo);
        } else {
            // Restaurar: recalculamos con el patrón
            ExamenVariante variante = varianteRepository.findByRolExamenIdAndLetraVariante(rolExamenId, calificacion.getLetraVariante())
                    .orElseThrow(() -> new IllegalStateException("Variante no encontrada: " + calificacion.getLetraVariante()));
            Map<String, String> patron = leerPatron(variante);
            Map<String, String> respuestas = leerRespuestasGuardadas(calificacion.getRespuestasDetectadasJson());
            Set<Integer> anuladas = preguntasAnuladas(rolExamenId, calificacion.getLetraVariante());

            ResultadoCalificacion res = calcularMetricas(patron, respuestas, anuladas);
            calificacion.setTotalReactivos(res.total());
            calificacion.setAciertos(res.aciertos());
            calificacion.setFallos(res.fallos());
            calificacion.setBlancos(res.blancos());
            calificacion.setDoblesMarcas(res.dobles());
            calificacion.setNotaSobre60(res.notaSobre60());
            calificacion.setNotaSobre100(res.notaSobre100());
            calificacion.setEstadoCalificacion(res.notaSobre100().doubleValue() >= 51 ? "APROBADO" : "REPROBADO");
            calificacion.setProcesadoPor(usuario + "_RESTAURACION_EXAMEN");
            calificacionRepository.save(calificacion);

            registrarAuditoriaAnulacion(rol, "EXAMEN_ESTUDIANTE_RESTAURADO", authentication, ipOrigen,
                    calificacion.getLetraVariante(), null,
                    "Examen restaurado para estudiante " + codigoEstudiante + " (" + calificacion.getEstudianteNombreCompleto() + "): " + motivo);
        }

        return mapearCalificacion(calificacion);
    }

    private void limpiarCalificacionesPreviasNoSincronizadas(RolExamen rol,
                                                             Authentication authentication,
                                                             String ipOrigen) {
        List<CalificacionOmr> previas = calificacionRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rol.getId());
        List<CalificacionOmr> eliminables = previas.stream()
                .filter(c -> !Boolean.TRUE.equals(c.getSincronizadoSea()))
                .filter(c -> !Boolean.TRUE.equals(c.getEsReprogramado()))
                .toList();
        if (eliminables.isEmpty()) {
            return;
        }
        int conservadas = previas.size() - eliminables.size();
        calificacionRepository.deleteAllInBatch(eliminables);
        String usuario = usuarioValido(authentication == null ? null : authentication.getName());
        try {
            Map<String, Object> detalles = new LinkedHashMap<>();
            detalles.put("accion", "LIMPIEZA_LOTE_OMR_PREVIO");
            detalles.put("eliminadasNoSincronizadas", eliminables.size());
            detalles.put("conservadasSincronizadasOReprogramadas", conservadas);
            detalles.put("fecha", LocalDateTime.now().toString());
            auditoriaRepository.save(AuditoriaEvaluacion.builder()
                    .rolExamen(rol)
                    .etapaOrigen(rol.getEstadoFlujo() != null ? rol.getEstadoFlujo().getValor() : "CALIFICADO")
                    .etapaDestino(rol.getEstadoFlujo() != null ? rol.getEstadoFlujo().getValor() : "CALIFICADO")
                    .accion("LIMPIEZA_LOTE_OMR_PREVIO")
                    .usuario(usuario)
                    .ipOrigen(ipOrigen == null || ipOrigen.isBlank() ? "127.0.0.1" : recortarIp(ipOrigen))
                    .detallesJson(objectMapper.writeValueAsString(detalles))
                    .build());
        } catch (IOException e) {
            log.error("Error al registrar auditoría de limpieza previa de lote OMR", e);
        }
    }

    @Transactional
    public void eliminarCalificacionEstudiante(String rolExamenId,
                                               String codigoEstudiante,
                                               Authentication authentication,
                                               String ipOrigen) {
        validarRolAnulacionExamen(authentication);
        RolExamen rol = rolExamenRepository.findById(rolExamenId)
                .orElseThrow(() -> new IllegalArgumentException("Rol de examen no encontrado: " + rolExamenId));
        String codigo = texto(codigoEstudiante);
        if (codigo.isBlank()) {
            throw new IllegalArgumentException("El código del estudiante es obligatorio.");
        }
        CalificacionOmr calificacion = calificacionRepository
                .findByRolExamenIdAndCodigoEstudiante(rolExamenId, codigo)
                .orElseThrow(() -> new IllegalArgumentException("No existe una calificación registrada para el código " + codigo + "."));
        if (Boolean.TRUE.equals(calificacion.getSincronizadoSea())) {
            throw new IllegalStateException("No se puede quitar una calificación que ya fue sincronizada con el SEA.");
        }
        if (Boolean.TRUE.equals(calificacion.getEsReprogramado())) {
            throw new IllegalStateException("Para una calificación registrada por reprogramación utilice la opción Revertir reprogramación.");
        }
        String nombre = calificacion.getEstudianteNombreCompleto();
        String variante = calificacion.getLetraVariante();
        BigDecimal notaPrevia = calificacion.getNotaSobre100();
        calificacionRepository.delete(calificacion);

        registrarAuditoriaAnulacion(rol, "CALIFICACION_OMR_ELIMINADA", authentication, ipOrigen,
                variante, null,
                "Calificación OMR eliminada para estudiante " + codigo + " (" + nombre + "), nota previa sobre 100: " + notaPrevia);
    }

    @Transactional
    public CalificacionOmrResponseDto registrarReprogramacionEstudiante(String rolExamenId,
                                                                        String codigoEstudiante,
                                                                        ReprogramacionOmrRequestDto request,
                                                                        Authentication authentication,
                                                                        String ipOrigen) {
        validarRolAnulacionExamen(authentication);
        RolExamen rol = rolExamenRepository.findById(rolExamenId)
                .orElseThrow(() -> new IllegalArgumentException("Rol de examen no encontrado: " + rolExamenId));

        if (rol.getEstadoFlujo() == null || !Set.of("DEVUELTO", "PENDIENTE_NOTAS", "CALIFICADO", "CONFIRMADO").contains(rol.getEstadoFlujo().name())) {
            throw new IllegalStateException("Solo se puede registrar reprogramación para exámenes en devolución, calificación o confirmación.");
        }

        if (codigoEstudiante == null || codigoEstudiante.isBlank()) {
            throw new IllegalArgumentException("El código del estudiante es obligatorio.");
        }
        String codigo = codigoEstudiante.trim();

        if (request.getFechaExamenReprogramado() == null) {
            throw new IllegalArgumentException("La fecha del examen reprogramado es obligatoria.");
        }
        if (request.getMotivo() == null || request.getMotivo().trim().length() < 5) {
            throw new IllegalArgumentException("El motivo o justificación de la reprogramación es obligatorio (mínimo 5 caracteres).");
        }

        BigDecimal nota100 = request.getNotaSobre100();
        BigDecimal nota60 = request.getNotaSobre60();

        if (nota100 == null && nota60 == null) {
            throw new IllegalArgumentException("Debe proporcionar al menos una nota (sobre 100 o sobre 60).");
        }

        if (nota100 != null) {
            if (nota100.compareTo(BigDecimal.ZERO) < 0 || nota100.compareTo(BigDecimal.valueOf(100)) > 0) {
                throw new IllegalArgumentException("La nota sobre 100 debe estar entre 0 y 100.");
            }
            if (nota60 == null) {
                nota60 = nota100.multiply(BigDecimal.valueOf(60)).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
            }
        } else {
            if (nota60.compareTo(BigDecimal.ZERO) < 0 || nota60.compareTo(BigDecimal.valueOf(60)) > 0) {
                throw new IllegalArgumentException("La nota sobre 60 debe estar entre 0 y 60.");
            }
            nota100 = nota60.multiply(BigDecimal.valueOf(100)).divide(BigDecimal.valueOf(60), 2, RoundingMode.HALF_UP);
        }

        MapeoEstudianteVariante mapeo = mapeoRepository.findByRolExamenIdAndCodigoEstudiante(rolExamenId, codigo)
                .orElseThrow(() -> new IllegalArgumentException("El estudiante con código " + codigo + " no pertenece a la nómina oficial de esta evaluación."));

        CalificacionOmr calificacion = calificacionRepository
                .findByRolExamenIdAndCodigoEstudiante(rolExamenId, codigo)
                .orElseGet(() -> {
                    CalificacionOmr nueva = new CalificacionOmr();
                    nueva.setRolExamenId(rolExamenId);
                    nueva.setCodigoEstudiante(codigo);
                    nueva.setEstudianteNombreCompleto(nombreCompleto(mapeo));
                    nueva.setLetraVariante(mapeo.getLetraVariante());
                    nueva.setTotalReactivos(30);
                    nueva.setRespuestasDetectadasJson("{\"tipo\":\"EXAMEN_ORAL_REPROGRAMADO\"}");
                    return nueva;
                });

        int totalReactivos = calificacion.getTotalReactivos() != null && calificacion.getTotalReactivos() > 0 ? calificacion.getTotalReactivos() : 30;
        int aciertos = nota100.multiply(BigDecimal.valueOf(totalReactivos)).divide(BigDecimal.valueOf(100), 0, RoundingMode.HALF_UP).intValue();
        int fallos = Math.max(0, totalReactivos - aciertos);

        calificacion.setTotalReactivos(totalReactivos);
        calificacion.setAciertos(aciertos);
        calificacion.setFallos(fallos);
        calificacion.setBlancos(0);
        calificacion.setDoblesMarcas(0);
        calificacion.setNotaSobre60(nota60);
        calificacion.setNotaSobre100(nota100);
        calificacion.setEstadoCalificacion(nota100.doubleValue() >= 51 ? "APROBADO" : "REPROBADO");
        calificacion.setEsReprogramado(true);
        calificacion.setFechaExamenReprogramado(request.getFechaExamenReprogramado());
        calificacion.setMotivoReprogramacion(request.getMotivo().trim());
        calificacion.setComprobanteReprogramacion(request.getComprobantePago() == null || request.getComprobantePago().isBlank() ? null : request.getComprobantePago().trim());
        calificacion.setObservacionReprogramacion(request.getObservaciones() == null || request.getObservaciones().isBlank() ? null : request.getObservaciones().trim());

        String usuario = usuarioValido(authentication == null ? null : authentication.getName());
        calificacion.setReprogramadoPor(usuario);
        calificacion.setFechaReprogramacion(LocalDateTime.now());
        calificacion.setProcesadoPor(usuario + "_REPROGRAMACION_ORAL");

        CalificacionOmr guardada = calificacionRepository.save(calificacion);

        if (reprogramacionAgendaSyncService != null) {
            reprogramacionAgendaSyncService.marcarEstudianteCalificado(rolExamenId, codigo);
        }

        // Auditoría formal
        try {
            Map<String, Object> auditoriaData = new LinkedHashMap<>();
            auditoriaData.put("accion", "REPROGRAMACION_EXAMEN_ORAL");
            auditoriaData.put("codigoEstudiante", codigo);
            auditoriaData.put("estudianteNombre", calificacion.getEstudianteNombreCompleto());
            auditoriaData.put("letraVariante", calificacion.getLetraVariante());
            auditoriaData.put("notaSobre60", nota60);
            auditoriaData.put("notaSobre100", nota100);
            auditoriaData.put("estadoCalificacion", calificacion.getEstadoCalificacion());
            auditoriaData.put("fechaExamenReprogramado", request.getFechaExamenReprogramado().toString());
            auditoriaData.put("comprobantePago", calificacion.getComprobanteReprogramacion());
            auditoriaData.put("motivo", calificacion.getMotivoReprogramacion());
            auditoriaData.put("observaciones", calificacion.getObservacionReprogramacion());
            auditoriaData.put("usuario", usuario);
            auditoriaData.put("fechaRegistro", LocalDateTime.now().toString());

            auditoriaRepository.save(AuditoriaEvaluacion.builder()
                    .rolExamen(rol)
                    .etapaOrigen(rol.getEstadoFlujo().getValor())
                    .etapaDestino(rol.getEstadoFlujo().getValor())
                    .accion("REPROGRAMACION_EXAMEN_ORAL")
                    .usuario(usuario)
                    .ipOrigen(ipOrigen == null || ipOrigen.isBlank() ? "127.0.0.1" : ipOrigen)
                    .detallesJson(objectMapper.writeValueAsString(auditoriaData))
                    .build());
        } catch (IOException e) {
            log.error("Error al registrar auditoría de reprogramación oral OMR", e);
        }

        return mapearCalificacion(guardada);
    }

    @Transactional
    public CalificacionOmrResponseDto revertirReprogramacionEstudiante(String rolExamenId,
                                                                       String codigoEstudiante,
                                                                       Authentication authentication,
                                                                       String ipOrigen) {
        validarRolAnulacionExamen(authentication);
        RolExamen rol = rolExamenRepository.findById(rolExamenId)
                .orElseThrow(() -> new IllegalArgumentException("Rol de examen no encontrado: " + rolExamenId));

        if (codigoEstudiante == null || codigoEstudiante.isBlank()) {
            throw new IllegalArgumentException("El código del estudiante es obligatorio.");
        }
        String codigo = codigoEstudiante.trim();

        CalificacionOmr calificacion = calificacionRepository
                .findByRolExamenIdAndCodigoEstudiante(rolExamenId, codigo)
                .orElseThrow(() -> new IllegalArgumentException("No se encontró la calificación para el estudiante " + codigo));

        if (!Boolean.TRUE.equals(calificacion.getEsReprogramado())) {
            throw new IllegalStateException("El estudiante no tiene una calificación por reprogramación.");
        }

        calificacion.setEsReprogramado(false);
        calificacion.setFechaExamenReprogramado(null);
        calificacion.setMotivoReprogramacion(null);
        calificacion.setComprobanteReprogramacion(null);
        calificacion.setObservacionReprogramacion(null);

        String usuario = usuarioValido(authentication == null ? null : authentication.getName());
        calificacion.setProcesadoPor(usuario + "_REVERSION_REPROGRAMACION");

        // Si tenía respuestas OMR escaneadas previamente, recalcularlas con el patrón
        Map<String, String> respuestas = leerRespuestasGuardadas(calificacion.getRespuestasDetectadasJson());
        if (!respuestas.isEmpty() && !"EXAMEN_ORAL_REPROGRAMADO".equals(respuestas.get("tipo"))) {
            ExamenVariante variante = varianteRepository.findByRolExamenIdAndLetraVariante(rolExamenId, calificacion.getLetraVariante())
                    .orElse(null);
            if (variante != null) {
                Map<String, String> patron = leerPatron(variante);
                Set<Integer> anuladas = preguntasAnuladas(rolExamenId, calificacion.getLetraVariante());
                aplicarMetricas(calificacion, patron, respuestas, anuladas);
            }
        } else {
            // Era un estudiante ausente en el escaneo original
            calificacion.setNotaSobre60(BigDecimal.ZERO);
            calificacion.setNotaSobre100(BigDecimal.ZERO);
            calificacion.setAciertos(0);
            calificacion.setFallos(0);
            calificacion.setBlancos(calificacion.getTotalReactivos() != null ? calificacion.getTotalReactivos() : 30);
            calificacion.setDoblesMarcas(0);
            calificacion.setEstadoCalificacion("REPROBADO");
        }

        CalificacionOmr guardada = calificacionRepository.save(calificacion);

        if (reprogramacionAgendaSyncService != null) {
            reprogramacionAgendaSyncService.marcarEstudianteCalificado(rolExamenId, codigo);
        }

        try {
            Map<String, Object> auditoriaData = new LinkedHashMap<>();
            auditoriaData.put("accion", "REPROGRAMACION_EXAMEN_REVERTIDA");
            auditoriaData.put("codigoEstudiante", codigo);
            auditoriaData.put("estudianteNombre", calificacion.getEstudianteNombreCompleto());
            auditoriaData.put("usuario", usuario);
            auditoriaData.put("fecha", LocalDateTime.now().toString());

            auditoriaRepository.save(AuditoriaEvaluacion.builder()
                    .rolExamen(rol)
                    .etapaOrigen(rol.getEstadoFlujo().getValor())
                    .etapaDestino(rol.getEstadoFlujo().getValor())
                    .accion("REPROGRAMACION_EXAMEN_REVERTIDA")
                    .usuario(usuario)
                    .ipOrigen(ipOrigen == null || ipOrigen.isBlank() ? "127.0.0.1" : ipOrigen)
                    .detallesJson(objectMapper.writeValueAsString(auditoriaData))
                    .build());
        } catch (IOException e) {
            log.error("Error al registrar auditoría de reversión de reprogramación OMR", e);
        }

        return mapearCalificacion(guardada);
    }

    @Transactional(readOnly = true)
    public List<EstudianteNominaOmrDto> listarEstudiantesNomina(String rolExamenId) {
        List<MapeoEstudianteVariante> mapeos = mapeoRepository.findByRolExamenId(rolExamenId);
        Map<String, CalificacionOmr> calificacionesMap = calificacionRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rolExamenId)
                .stream()
                .collect(Collectors.toMap(CalificacionOmr::getCodigoEstudiante, c -> c, (c1, c2) -> c1));

        return mapeos.stream()
                .sorted(Comparator.comparing((MapeoEstudianteVariante m) -> nombreCompleto(m).toLowerCase(Locale.ROOT)))
                .map(m -> {
                    CalificacionOmr c = calificacionesMap.get(m.getCodigoEstudiante());
                    return EstudianteNominaOmrDto.builder()
                            .codigoEstudiante(m.getCodigoEstudiante())
                            .nombreCompleto(nombreCompleto(m))
                            .letraVariante(m.getLetraVariante())
                            .yaCalificado(c != null)
                            .esReprogramado(c != null && Boolean.TRUE.equals(c.getEsReprogramado()))
                            .notaSobre60(c != null ? c.getNotaSobre60() : null)
                            .notaSobre100(c != null ? c.getNotaSobre100() : null)
                            .estadoCalificacion(c != null ? c.getEstadoCalificacion() : "SIN_CALIFICACION")
                            .fechaExamenReprogramado(c != null ? c.getFechaExamenReprogramado() : null)
                            .sincronizadoSea(c != null && Boolean.TRUE.equals(c.getSincronizadoSea()))
                            .fechaSincronizacionSea(c != null ? c.getFechaSincronizacionSea() : null)
                            .build();
                })
                .toList();
    }

    private void validarRolAjuste(Authentication authentication) {
        boolean autorizado = authentication != null && authentication.getAuthorities().stream()
                .anyMatch(authority -> "ROLE_RESPONSABLE_EVALUACIONES".equals(authority.getAuthority())
                        || "ROLE_PERSONAL_EVALUACIONES".equals(authority.getAuthority())
                        || "ROLE_ADMINISTRADOR_SISTEMA".equals(authority.getAuthority()));
        if (!autorizado) {
            throw new AccessDeniedException("Solo el personal o responsable de evaluaciones o el administrador pueden realizar esta acción.");
        }
    }

    private void validarRolAnulacionExamen(Authentication authentication) {
        boolean autorizado = authentication != null && authentication.getAuthorities().stream()
                .anyMatch(authority -> "ROLE_RESPONSABLE_EVALUACIONES".equals(authority.getAuthority())
                        || "ROLE_PERSONAL_EVALUACIONES".equals(authority.getAuthority())
                        || "ROLE_ADMINISTRADOR_SISTEMA".equals(authority.getAuthority()));
        if (!autorizado) {
            throw new AccessDeniedException("Solo el personal o responsable de evaluaciones o el administrador pueden realizar esta acción.");
        }
    }

    private record ResultadoCalificacion(int total, int aciertos, int fallos, int blancos, int dobles,
                                         BigDecimal notaSobre60, BigDecimal notaSobre100) {}

    /**
     * Devuelve el patrón cuando el examen ya fue devuelto y pasó a la etapa
     * de notas, o cuando ya quedó calificado. Las claves se leen desde el
     * contenido protegido de cada variante para evitar depender de la columna
     * histórica en texto plano.
     */
    @Transactional(readOnly = true)
    public PatronCalificadoResponseDto consultarPatronCalificado(String rolExamenId) {
        return consultarPatronCalificado(rolExamenId, null);
    }

    @Transactional(readOnly = true)
    public PatronCalificadoResponseDto consultarPatronCalificado(String rolExamenId,
                                                                  Authentication authentication) {
        RolExamen rol = rolExamenRepository.findById(rolExamenId)
                .orElseThrow(() -> new IllegalArgumentException("Rol de examen no encontrado: " + rolExamenId));
        politicaTiempoEvaluacionesService.exigirPatronHabilitado(rol, authentication);
        if (rol.getEstadoFlujo() == null || !Set.of("DEVUELTO", "PENDIENTE_NOTAS", "CALIFICADO", "CONFIRMADO")
                .contains(rol.getEstadoFlujo().name())) {
            throw new IllegalStateException("El patrón solo puede consultarse una vez que el examen ha sido devuelto o en etapas posteriores.");
        }

        List<MapeoEstudianteVariante> mapeos = mapeoRepository.findByRolExamenId(rolExamenId);
        List<PatronCalificadoResponseDto.VariantePatronDto> variantes = varianteRepository.findByRolExamenId(rolExamenId)
                .stream()
                .sorted(Comparator.comparing(ExamenVariante::getLetraVariante))
                .map(variante -> {
                    JsonNode contenido = leerContenidoVariante(variante);
                    Map<String, String> respuestas = leerPatron(contenido);
                    if (respuestas.isEmpty()) {
                        throw new IllegalStateException("La variante " + variante.getLetraVariante() + " no tiene un patrón protegido disponible.");
                    }
                    PatronCalificadoResponseDto.VariantePatronDto dto = new PatronCalificadoResponseDto.VariantePatronDto();
                    dto.setLetra(variante.getLetraVariante());
                    dto.setTotalPreguntas(variante.getTotalPreguntas() == null ? respuestas.size() : variante.getTotalPreguntas());
                    dto.setRespuestas(respuestas);
                    Set<Integer> anuladas = preguntasAnuladas(rolExamenId, variante.getLetraVariante());
                    dto.setPreguntasAnuladas(new ArrayList<>(anuladas));
                    List<PatronCalificadoResponseDto.TrazabilidadPreguntaDto> trazabilidad = leerTrazabilidad(contenido);
                    if (trazabilidad != null && !anuladas.isEmpty()) {
                        for (PatronCalificadoResponseDto.TrazabilidadPreguntaDto traza : trazabilidad) {
                            if (traza.getNumeroPresentado() != null && anuladas.contains(traza.getNumeroPresentado())) {
                                traza.setAnulada(true);
                            }
                        }
                    }
                    dto.setTrazabilidad(trazabilidad);
                    dto.setEstudiantes(mapeos.stream()
                            .filter(mapeo -> variante.getLetraVariante().equalsIgnoreCase(mapeo.getLetraVariante()))
                            .sorted(Comparator.comparing((MapeoEstudianteVariante mapeo) ->
                                    nombreCompleto(mapeo).toLowerCase(Locale.ROOT)))
                            .map(mapeo -> {
                                PatronCalificadoResponseDto.EstudiantePatronDto estudiante =
                                        new PatronCalificadoResponseDto.EstudiantePatronDto();
                                estudiante.setCodigoEstudiante(mapeo.getCodigoEstudiante());
                                estudiante.setNombreCompleto(nombreCompleto(mapeo));
                                return estudiante;
                            })
                            .toList());
                    return dto;
                })
                .toList();

        if (variantes.isEmpty()) {
            throw new IllegalStateException("No existe un patrón persistido para esta evaluación.");
        }

        PatronCalificadoResponseDto respuesta = new PatronCalificadoResponseDto();
        respuesta.setRolExamenId(rolExamenId);
        respuesta.setEstado(rol.getEstadoFlujo().name());
        respuesta.setVariantes(variantes);
        return respuesta;
    }

    /**
     * Genera el patrón en memoria para impresión, reutilizando la misma
     * consulta protegida que alimenta la vista de solo lectura.
     */
    @Transactional
    public byte[] generarPatronCalificadoPdf(String rolExamenId, String usuario, String ipOrigen) {
        return generarPatronCalificadoPdf(rolExamenId, usuario, ipOrigen, null);
    }

    @Transactional
    public byte[] generarPatronCalificadoPdf(String rolExamenId, String usuario, String ipOrigen,
                                              Authentication authentication) {
        RolExamen rol = rolExamenRepository.findById(rolExamenId)
                .orElseThrow(() -> new IllegalArgumentException("Rol de examen no encontrado: " + rolExamenId));
        try {
            byte[] pdf = patronOmrPdfService.generar(rol, consultarPatronCalificado(rolExamenId, authentication));
            auditoriaRepository.save(AuditoriaEvaluacion.builder()
                    .rolExamen(rol)
                    .etapaOrigen(rol.getEstadoFlujo().getValor())
                    .etapaDestino(rol.getEstadoFlujo().getValor())
                    .accion("IMPRESION_PATRON_CALIFICADO")
                    .usuario(usuarioValido(usuario))
                    .ipOrigen(recortarIp(ipOrigen))
                    .detallesJson("{\"variantes\":\"oficiales\"}")
                    .build());
            return pdf;
        } catch (IOException exception) {
            throw new IllegalStateException("No se pudo generar el PDF del patrón oficial.", exception);
        }
    }

    @Transactional(readOnly = true)
    public ConfiguracionOmrDto obtenerConfiguracion() {
        return mapearConfiguracion(configuracionGeneral());
    }

    @Transactional
    public ConfiguracionOmrDto guardarConfiguracion(ConfiguracionOmrDto request) {
        request.setAlcance("GENERAL");
        request.setCampusClave(null);
        request.setCampusNombre(null);
        request.setImpresoraClave(null);
        return guardarConfiguracionPorAlcance(request);
    }

    @Transactional(readOnly = true)
    public List<ConfiguracionOmrDto> listarConfiguraciones() {
        return configuracionRepository.findAllByOrderByAlcanceAscCampusNombreAscImpresoraClaveAsc()
                .stream()
                .filter(ConfiguracionOmr::isActivo)
                .map(this::mapearConfiguracion)
                .toList();
    }

    @Transactional
    public ConfiguracionOmrDto guardarConfiguracionPorAlcance(ConfiguracionOmrDto request) {
        String alcance = normalizarAlcance(request.getAlcance());
        String campusClave = clave(request.getCampusClave());
        String campusNombre = texto(request.getCampusNombre());
        String impresoraClave = clave(request.getImpresoraClave());
        campusClave = campusClave.isBlank() ? null : campusClave;
        campusNombre = campusNombre.isBlank() ? null : campusNombre;
        impresoraClave = impresoraClave.isBlank() ? null : impresoraClave;
        validarAlcance(alcance, campusClave, impresoraClave);
        final String campusClaveFiltro = campusClave;
        final String impresoraClaveFiltro = impresoraClave;

        ConfiguracionOmr configuracion = request.getId() == null ? null : configuracionRepository.findById(request.getId())
                .filter(ConfiguracionOmr::isActivo)
                .filter(item -> alcance.equals(item.getAlcance())
                        && igual(item.getCampusClave(), campusClaveFiltro)
                        && igual(item.getImpresoraClave(), impresoraClaveFiltro))
                .orElse(null);
        if (configuracion == null) {
            configuracion = configuracionRepository.findAll().stream()
                .filter(item -> item.isActivo()
                        && alcance.equals(item.getAlcance())
                        && igual(item.getCampusClave(), campusClaveFiltro)
                        && igual(item.getImpresoraClave(), impresoraClaveFiltro))
                .findFirst()
                .orElseGet(() -> {
                    ConfiguracionOmr nueva = configuracionDefecto();
                    nueva.setId(siguienteId());
                    return nueva;
                });
        }

        configuracion.setAlcance(alcance);
        configuracion.setCampusClave(campusClave);
        configuracion.setCampusNombre(campusNombre);
        configuracion.setImpresoraClave(impresoraClave);
        configuracion.setActivo("GENERAL".equals(alcance) || request.getActivo() == null || request.getActivo());
        if (request.getUmbralDensidadMarca() != null) configuracion.setUmbralDensidadMarca(request.getUmbralDensidadMarca());
        if (request.getUmbralDiferencialDoble() != null) configuracion.setUmbralDiferencialDoble(request.getUmbralDiferencialDoble());
        if (request.getUmbralBinarioGrilla() != null) configuracion.setUmbralBinarioGrilla(request.getUmbralBinarioGrilla());
        if (request.getNivelTintaMarca() != null) configuracion.setNivelTintaMarca(request.getNivelTintaMarca());
        if (request.getZonaCodigoX() != null) configuracion.setZonaCodigoX(request.getZonaCodigoX());
        if (request.getZonaCodigoY() != null) configuracion.setZonaCodigoY(request.getZonaCodigoY());
        if (request.getZonaCodigoAncho() != null) configuracion.setZonaCodigoAncho(request.getZonaCodigoAncho());
        if (request.getZonaCodigoAlto() != null) configuracion.setZonaCodigoAlto(request.getZonaCodigoAlto());
        if (request.getEscalaOcr() != null) configuracion.setEscalaOcr(request.getEscalaOcr());
        if (request.getRadioBusquedaPixeles() != null) configuracion.setRadioBusquedaPixeles(request.getRadioBusquedaPixeles());
        configuracion.setActualizadoEn(LocalDateTime.now());
        configuracion.setActualizadoPor(usuarioValido(request.getActualizadoPor()));
        return mapearConfiguracion(configuracionRepository.save(configuracion));
    }

    @Transactional
    public void eliminarConfiguracion(Short id) {
        ConfiguracionOmr configuracion = configuracionRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Configuración OMR no encontrada."));
        if ("GENERAL".equals(configuracion.getAlcance())) {
            throw new IllegalArgumentException("La configuración general no se puede eliminar; restaure sus valores predeterminados.");
        }
        configuracion.setActivo(false);
        configuracion.setActualizadoEn(LocalDateTime.now());
        configuracion.setActualizadoPor("ADMIN_EVALUACIONES");
        configuracionRepository.save(configuracion);
    }

    private ConfiguracionOmr configuracionGeneral() {
        return configuracionRepository.findAll().stream()
                .filter(item -> item.isActivo() && "GENERAL".equals(item.getAlcance()))
                .findFirst()
                .orElseGet(() -> configuracionRepository.findById((short) 1).orElseGet(this::configuracionDefecto));
    }

    private Short siguienteId() {
        return configuracionRepository.findAll().stream()
                .map(ConfiguracionOmr::getId)
                .filter(java.util.Objects::nonNull)
                .max(Short::compareTo)
                .map(maximo -> (short) (maximo + 1))
                .orElse((short) 1);
    }

    private void validarAlcance(String alcance, String campusClave, String impresoraClave) {
        if ("GENERAL".equals(alcance) && (!texto(campusClave).isBlank() || !texto(impresoraClave).isBlank())) {
            throw new IllegalArgumentException("La configuración general no puede tener campus ni impresora.");
        }
        if ("CAMPUS".equals(alcance) && texto(campusClave).isBlank()) {
            throw new IllegalArgumentException("Debe indicar el campus para una configuración por campus.");
        }
        if ("IMPRESORA".equals(alcance) && texto(impresoraClave).isBlank()) {
            throw new IllegalArgumentException("Debe indicar la impresora para una configuración por impresora.");
        }
    }

    private String normalizarAlcance(String alcance) {
        String valor = texto(alcance).toUpperCase(Locale.ROOT);
        return List.of("GENERAL", "CAMPUS", "IMPRESORA").contains(valor) ? valor : "GENERAL";
    }

    private String clave(String valor) {
        return texto(valor).replaceAll("\\s+", " ").toUpperCase(Locale.ROOT);
    }

    private String texto(String valor) {
        return valor == null ? "" : valor.trim();
    }

    private boolean igual(String primero, String segundo) {
        return clave(primero).equals(clave(segundo));
    }

    private ConfiguracionOmr configuracionDefecto() {
        ConfiguracionOmr configuracion = new ConfiguracionOmr();
        configuracion.setId((short) 1);
        configuracion.setAlcance("GENERAL");
        configuracion.setActivo(true);
        configuracion.setUmbralDensidadMarca(new BigDecimal("70.00"));
        configuracion.setUmbralDiferencialDoble(new BigDecimal("18.00"));
        configuracion.setUmbralBinarioGrilla((short) 185);
        configuracion.setNivelTintaMarca((short) 145);
        configuracion.setZonaCodigoX(new BigDecimal("0.5300"));
        configuracion.setZonaCodigoY(new BigDecimal("0.0900"));
        configuracion.setZonaCodigoAncho(new BigDecimal("0.2200"));
        configuracion.setZonaCodigoAlto(new BigDecimal("0.0500"));
        configuracion.setEscalaOcr(new BigDecimal("2.50"));
        configuracion.setRadioBusquedaPixeles((short) 2);
        configuracion.setActualizadoPor("ADMIN_EVALUACIONES");
        return configuracion;
    }

    private ConfiguracionOmrDto mapearConfiguracion(ConfiguracionOmr configuracion) {
        ConfiguracionOmrDto dto = new ConfiguracionOmrDto();
        dto.setId(configuracion.getId());
        dto.setAlcance(configuracion.getAlcance());
        dto.setCampusClave(configuracion.getCampusClave());
        dto.setCampusNombre(configuracion.getCampusNombre());
        dto.setImpresoraClave(configuracion.getImpresoraClave());
        dto.setActivo(configuracion.isActivo());
        dto.setUmbralDensidadMarca(configuracion.getUmbralDensidadMarca());
        dto.setUmbralDiferencialDoble(configuracion.getUmbralDiferencialDoble());
        dto.setUmbralBinarioGrilla(configuracion.getUmbralBinarioGrilla());
        dto.setNivelTintaMarca(configuracion.getNivelTintaMarca());
        dto.setZonaCodigoX(configuracion.getZonaCodigoX());
        dto.setZonaCodigoY(configuracion.getZonaCodigoY());
        dto.setZonaCodigoAncho(configuracion.getZonaCodigoAncho());
        dto.setZonaCodigoAlto(configuracion.getZonaCodigoAlto());
        dto.setEscalaOcr(configuracion.getEscalaOcr());
        dto.setRadioBusquedaPixeles(configuracion.getRadioBusquedaPixeles());
        dto.setActualizadoEn(configuracion.getActualizadoEn());
        dto.setActualizadoPor(configuracion.getActualizadoPor());
        return dto;
    }

    @Transactional
    public CalificacionOmrResponseDto ajustarCalificacion(String rolExamenId, AjustarCalificacionOmrRequestDto request) {
        return ajustarCalificacion(rolExamenId, request, null);
    }

    @Transactional
    public CalificacionOmrResponseDto ajustarCalificacion(String rolExamenId,
                                                         AjustarCalificacionOmrRequestDto request,
                                                         Authentication authentication) {
        return ajustarCalificacion(rolExamenId, request, authentication, null);
    }

    @Transactional
    public CalificacionOmrResponseDto ajustarCalificacion(String rolExamenId,
                                                         AjustarCalificacionOmrRequestDto request,
                                                         Authentication authentication,
                                                         String ipOrigen) {
        RolExamen rolParaAuditoria = request.isAjusteManual()
                ? validarAjusteManual(rolExamenId, authentication)
                : null;
        String codigo = request.getCodigoEstudiante() == null ? "" : request.getCodigoEstudiante().trim();
        if (codigo.isBlank()) {
            throw new IllegalArgumentException("El código del estudiante es obligatorio.");
        }

        MapeoEstudianteVariante mapeo = mapeoRepository.findByRolExamenIdAndCodigoEstudiante(rolExamenId, codigo)
                .orElseThrow(() -> new IllegalArgumentException(
                        "El código " + codigo + " no pertenece a la nómina oficial de esta evaluación."));
        ExamenVariante variante = varianteRepository.findById(mapeo.getVarianteId())
                .orElseThrow(() -> new IllegalStateException("No existe el patrón de la variante asignada al estudiante."));

        if (request.getCodigoAnterior() != null && !request.getCodigoAnterior().isBlank()
                && !request.getCodigoAnterior().trim().equals(codigo)) {
            calificacionRepository.findByRolExamenIdAndCodigoEstudiante(rolExamenId, request.getCodigoAnterior().trim())
                    .ifPresent(calificacionRepository::delete);
        }

        Map<String, String> respuestas = normalizarRespuestas(request.getRespuestas());
        Map<String, String> patron = leerPatron(variante);
        ResultadoCalificacion resultado = calcularMetricas(patron, respuestas,
                preguntasAnuladas(rolExamenId, mapeo.getLetraVariante()));

        CalificacionOmr calificacion = calificacionRepository
                .findByRolExamenIdAndCodigoEstudiante(rolExamenId, codigo)
                .orElseGet(CalificacionOmr::new);
        Map<String, String> respuestasPrevias = leerRespuestasGuardadas(calificacion.getRespuestasDetectadasJson());
        calificacion.setRolExamenId(rolExamenId);
        calificacion.setCodigoEstudiante(codigo);
        calificacion.setEstudianteNombreCompleto(nombreCompleto(mapeo));
        calificacion.setLetraVariante(mapeo.getLetraVariante());
        calificacion.setTotalReactivos(resultado.total());
        if (Boolean.TRUE.equals(request.getExamenAnulado())) {
            calificacion.setAciertos(0);
            calificacion.setFallos(0);
            calificacion.setBlancos(0);
            calificacion.setDoblesMarcas(0);
            calificacion.setNotaSobre60(BigDecimal.ZERO);
            calificacion.setNotaSobre100(BigDecimal.ZERO);
            calificacion.setEstadoCalificacion("ANULADO");
        } else {
            calificacion.setAciertos(resultado.aciertos());
            calificacion.setFallos(resultado.fallos());
            calificacion.setBlancos(resultado.blancos());
            calificacion.setDoblesMarcas(resultado.dobles());
            calificacion.setNotaSobre60(resultado.notaSobre60());
            calificacion.setNotaSobre100(resultado.notaSobre100());
            calificacion.setEstadoCalificacion(resultado.notaSobre100().doubleValue() >= 51 ? "APROBADO" : "REPROBADO");
        }
        try {
            calificacion.setRespuestasDetectadasJson(objectMapper.writeValueAsString(respuestas));
        } catch (IOException exception) {
            throw new IllegalStateException("No se pudieron serializar las respuestas ajustadas.", exception);
        }
        String usuario = authentication != null ? authentication.getName() : request.getUsuario();
        calificacion.setProcesadoPor(usuarioValido(usuario) + (Boolean.TRUE.equals(request.getExamenAnulado()) ? "_ANULACION_EXAMEN" : "_AJUSTE_OMR"));
        CalificacionOmr guardada = calificacionRepository.save(calificacion);

        if (reprogramacionAgendaSyncService != null) {
            reprogramacionAgendaSyncService.marcarEstudianteCalificado(rolExamenId, codigo);
        }
        if (request.isAjusteManual() || Boolean.TRUE.equals(request.getExamenAnulado())) {
            Map<String, String> respuestasOriginales = request.getRespuestasOriginales() == null
                    ? respuestasPrevias
                    : normalizarRespuestas(request.getRespuestasOriginales());
            if (rolParaAuditoria != null) {
                registrarAuditoriaAjusteManual(rolParaAuditoria, guardada, request.getPagina(),
                        respuestasOriginales, respuestas, authentication, ipOrigen);
            }
        }
        return mapearCalificacion(guardada);
    }

    private RolExamen validarAjusteManual(String rolExamenId, Authentication authentication) {
        boolean autorizado = authentication != null && authentication.getAuthorities().stream()
                .anyMatch(authority -> "ROLE_RESPONSABLE_EVALUACIONES".equals(authority.getAuthority())
                        || "ROLE_PERSONAL_EVALUACIONES".equals(authority.getAuthority())
                        || "ROLE_ADMINISTRADOR_SISTEMA".equals(authority.getAuthority()));
        if (!autorizado) {
            throw new AccessDeniedException("Solo el personal o responsable de evaluaciones o el administrador pueden ajustar manualmente los incisos.");
        }
        RolExamen rol = rolExamenRepository.findById(rolExamenId)
                .orElseThrow(() -> new IllegalArgumentException("Rol de examen no encontrado: " + rolExamenId));
        if (rol.getEstadoFlujo() == null || !Set.of("DEVUELTO", "PENDIENTE_NOTAS", "CALIFICADO", "CONFIRMADO").contains(rol.getEstadoFlujo().name())) {
            throw new IllegalStateException("Los incisos solo pueden ajustarse mientras la evaluación está devuelta, pendiente de notas, calificada o confirmada.");
        }
        if (rol.getModalidad() != ModalidadExamen.PRESENCIAL_CARTILLA) {
            throw new IllegalStateException("El ajuste manual de incisos solo aplica a evaluaciones con cartilla OMR.");
        }
        return rol;
    }

    private void registrarAuditoriaAjusteManual(RolExamen rol,
                                                CalificacionOmr calificacion,
                                                Integer pagina,
                                                Map<String, String> respuestasOriginales,
                                                Map<String, String> respuestasNuevas,
                                                Authentication authentication,
                                                String ipOrigen) {
        List<Map<String, Object>> cambios = new ArrayList<>();
        Set<String> preguntas = new java.util.TreeSet<>();
        preguntas.addAll(respuestasOriginales.keySet());
        preguntas.addAll(respuestasNuevas.keySet());
        for (String pregunta : preguntas) {
            String anterior = respuestasOriginales.getOrDefault(pregunta, "");
            String nueva = respuestasNuevas.getOrDefault(pregunta, "");
            if (anterior.equalsIgnoreCase(nueva)) continue;
            Map<String, Object> cambio = new LinkedHashMap<>();
            cambio.put("pregunta", pregunta);
            cambio.put("respuestaAnterior", anterior);
            cambio.put("respuestaNueva", nueva);
            cambios.add(cambio);
        }
        if (cambios.isEmpty()) return;
        Map<String, Object> detalles = new LinkedHashMap<>();
        detalles.put("codigoEstudiante", calificacion.getCodigoEstudiante());
        detalles.put("variante", calificacion.getLetraVariante());
        detalles.put("pagina", pagina);
        detalles.put("cambios", cambios);
        try {
            auditoriaRepository.save(AuditoriaEvaluacion.builder()
                    .rolExamen(rol)
                    .etapaOrigen(rol.getEstadoFlujo().getValor())
                    .etapaDestino(rol.getEstadoFlujo().getValor())
                    .accion("CALIFICACION_OMR_AJUSTADA")
                    .usuario(usuarioValido(authentication == null ? null : authentication.getName()))
                    .ipOrigen(ipOrigen == null || ipOrigen.isBlank() ? "127.0.0.1" : ipOrigen)
                    .detallesJson(objectMapper.writeValueAsString(detalles))
                    .build());
        } catch (IOException exception) {
            throw new IllegalStateException("No se pudo registrar la auditoría del ajuste manual OMR.", exception);
        }
    }

    private Map<String, String> leerPatron(ExamenVariante variante) {
        return leerPatron(leerContenidoVariante(variante));
    }

    private Map<String, String> leerPatron(JsonNode contenido) {
        try {
            String patronJson = contenido.path("patronClavesJson").asText("");
            if (patronJson.isBlank()) return Map.of();
            return objectMapper.readValue(patronJson, new TypeReference<LinkedHashMap<String, String>>() {});
        } catch (IOException exception) {
            throw new IllegalStateException("No se pudo leer el patrón cifrado de la variante.", exception);
        }
    }

    private List<PatronCalificadoResponseDto.TrazabilidadPreguntaDto> leerTrazabilidad(JsonNode contenido) {
        String trazabilidadJson = contenido.path("trazabilidadPreguntasJson").asText("");
        if (trazabilidadJson.isBlank()) return List.of();
        try {
            return objectMapper.readValue(trazabilidadJson,
                    new TypeReference<List<PatronCalificadoResponseDto.TrazabilidadPreguntaDto>>() {});
        } catch (IOException exception) {
            throw new IllegalStateException("No se pudo leer la trazabilidad protegida de la variante.", exception);
        }
    }

    private JsonNode leerContenidoVariante(ExamenVariante variante) {
        try {
            return objectMapper.readTree(descifrarContenidoVariante(variante));
        } catch (IOException exception) {
            throw new IllegalStateException("No se pudo leer el contenido protegido de la variante.", exception);
        }
    }

    private String descifrarContenidoVariante(ExamenVariante variante) {
        if (variante.getContenidoSeguroCifrado() == null || variante.getContenidoSeguroCifrado().isBlank()) {
            throw new IllegalStateException("La variante no tiene contenido cifrado; debe regenerarse con la protección vigente");
        }
        BancoEncryptedPayload payload = BancoEncryptedPayload.builder()
                .ciphertext(variante.getContenidoSeguroCifrado())
                .nonce(variante.getContenidoSeguroNonce())
                .wrappedDataKey(variante.getContenidoSeguroDekEnvuelta())
                .keyReference(variante.getContenidoSeguroKekReferencia())
                .keyVersion(variante.getContenidoSeguroKekVersion())
                .algorithm(variante.getContenidoSeguroAlgoritmo())
                .build();
        return cifradoService.descifrarTexto(payload,
                "variante:" + variante.getId() + ":rol:" + variante.getRolExamenId());
    }

    private Map<String, String> normalizarRespuestas(Map<String, String> respuestas) {
        Map<String, String> normalizadas = new LinkedHashMap<>();
        if (respuestas == null) return normalizadas;
        respuestas.forEach((pregunta, respuesta) -> {
            if (pregunta == null || pregunta.isBlank()) return;
            String valor = respuesta == null ? "" : respuesta.trim().toUpperCase(Locale.ROOT);
            normalizadas.put(pregunta.trim(), "—".equals(valor) ? "" : valor);
        });
        return normalizadas;
    }

    private String nombreCompleto(MapeoEstudianteVariante mapeo) {
        return String.join(" ", List.of(mapeo.getNombres(), mapeo.getApellidoPaterno(), mapeo.getApellidoMaterno()).stream()
                .filter(valor -> valor != null && !valor.isBlank()).toList());
    }

    private String usuarioValido(String usuario) {
        return usuario == null || usuario.isBlank() ? "SISTEMA" : usuario.trim();
    }

    private String recortarIp(String ip) {
        if (ip == null || ip.isBlank()) return "127.0.0.1";
        String limpia = ip.trim();
        return limpia.length() <= 45 ? limpia : limpia.substring(0, 45);
    }

    private CalificacionOmrResponseDto mapearCalificacion(CalificacionOmr calificacion) {
        CalificacionOmrResponseDto dto = new CalificacionOmrResponseDto();
        dto.setId(calificacion.getId());
        dto.setRolExamenId(calificacion.getRolExamenId());
        dto.setCodigoEstudiante(calificacion.getCodigoEstudiante());
        dto.setEstudianteNombreCompleto(calificacion.getEstudianteNombreCompleto());
        dto.setLetraVariante(calificacion.getLetraVariante());
        dto.setTotalReactivos(calificacion.getTotalReactivos());
        dto.setAciertos(calificacion.getAciertos());
        dto.setFallos(calificacion.getFallos());
        dto.setBlancos(calificacion.getBlancos());
        dto.setDoblesMarcas(calificacion.getDoblesMarcas());
        dto.setNotaSobre60(calificacion.getNotaSobre60());
        dto.setNotaSobre100(calificacion.getNotaSobre100());
        dto.setEstadoCalificacion(calificacion.getEstadoCalificacion());
        dto.setRespuestasDetectadasJson(calificacion.getRespuestasDetectadasJson());
        dto.setDetalles(detallesCalificacion(calificacion));
        dto.setImagenCartillaAnotadaPath(calificacion.getImagenCartillaAnotadaPath());
        dto.setArchivoEscaneadoPath(calificacion.getArchivoEscaneadoPath());
        dto.setProcesadoPor(calificacion.getProcesadoPor());
        dto.setFechaProcesamiento(calificacion.getFechaProcesamiento());
        dto.setEsReprogramado(calificacion.getEsReprogramado());
        dto.setFechaExamenReprogramado(calificacion.getFechaExamenReprogramado());
        dto.setMotivoReprogramacion(calificacion.getMotivoReprogramacion());
        dto.setComprobanteReprogramacion(calificacion.getComprobanteReprogramacion());
        dto.setObservacionReprogramacion(calificacion.getObservacionReprogramacion());
        dto.setReprogramadoPor(calificacion.getReprogramadoPor());
        dto.setFechaReprogramacion(calificacion.getFechaReprogramacion());
        dto.setSincronizadoSea(calificacion.getSincronizadoSea());
        dto.setFechaSincronizacionSea(calificacion.getFechaSincronizacionSea());
        dto.setSincronizadoSeaPor(calificacion.getSincronizadoSeaPor());
        return dto;
    }

    private List<DetalleRespuestaOmrDto> detallesCalificacion(CalificacionOmr calificacion) {
        Map<String, String> respuestas = new LinkedHashMap<>();
        if (calificacion.getRespuestasDetectadasJson() != null && !calificacion.getRespuestasDetectadasJson().isBlank()) {
            try {
                respuestas = objectMapper.readValue(calificacion.getRespuestasDetectadasJson(), new TypeReference<LinkedHashMap<String, String>>() {});
            } catch (IOException exception) {
                throw new IllegalStateException("No se pudieron leer las respuestas guardadas del OMR.", exception);
            }
        }
        Map<String, String> patron = varianteRepository
                .findByRolExamenIdAndLetraVariante(calificacion.getRolExamenId(), calificacion.getLetraVariante())
                .map(this::leerPatron)
                .orElse(Map.of());
        Map<Integer, AnulacionPreguntaOmr> anulaciones = anulacionRepository
                .findByRolExamenIdAndLetraVarianteAndActivoTrueOrderByNumeroPreguntaAsc(
                        calificacion.getRolExamenId(), calificacion.getLetraVariante())
                .stream()
                .collect(java.util.stream.Collectors.toMap(AnulacionPreguntaOmr::getNumeroPregunta,
                        anulacion -> anulacion, (primera, segunda) -> primera));
        int total = patron.isEmpty()
                ? (calificacion.getTotalReactivos() == null ? 0 : calificacion.getTotalReactivos())
                : patron.size();
        List<DetalleRespuestaOmrDto> detalles = new ArrayList<>();
        for (int pregunta = 1; pregunta <= total; pregunta++) {
            String numero = String.valueOf(pregunta);
            AnulacionPreguntaOmr anulacion = anulaciones.get(pregunta);
            String respuesta = respuestas.getOrDefault(numero, "");
            String correcta = patron.getOrDefault(numero, "");
            String estado;
            if (respuesta.isBlank()) {
                estado = "EN_BLANCO";
            } else if (respuesta.length() > 1) {
                estado = "DOBLE_MARCA";
            } else if (correcta.isBlank()) {
                estado = "SIN_PATRON";
            } else {
                estado = respuesta.equalsIgnoreCase(correcta) ? "CORRECTA" : "INCORRECTA";
            }
            DetalleRespuestaOmrDto detalle = new DetalleRespuestaOmrDto();
            detalle.setPregunta(pregunta);
            detalle.setRespuesta(respuesta);
            detalle.setRespuestaCorrecta(correcta);
            detalle.setAnulada(anulacion != null);
            detalle.setMotivoAnulacion(anulacion == null ? null : anulacion.getMotivo());
            detalle.setEstado(anulacion != null ? "ANULADA" : estado);
            detalles.add(detalle);
        }
        return detalles;
    }

    public void registrarResultado(String mensaje) throws IOException {
        JsonNode resultado = objectMapper.readTree(mensaje);
        resultados.put(resultado.path("jobId").asText(), resultado);
    }
}
