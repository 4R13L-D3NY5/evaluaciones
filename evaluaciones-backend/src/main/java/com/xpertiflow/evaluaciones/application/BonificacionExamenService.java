package com.xpertiflow.evaluaciones.application;

import com.xpertiflow.evaluaciones.api.dto.sincronizacion.BonificacionEstudianteDetalleDto;
import com.xpertiflow.evaluaciones.api.dto.sincronizacion.BonificacionEstudianteInputDto;
import com.xpertiflow.evaluaciones.api.dto.sincronizacion.ImportarBonificacionesRequestDto;
import com.xpertiflow.evaluaciones.api.dto.sincronizacion.LoteBonificacionDto;
import com.xpertiflow.evaluaciones.domain.entity.BonificacionEstudiante;
import com.xpertiflow.evaluaciones.domain.entity.LoteBonificacion;
import com.xpertiflow.evaluaciones.domain.entity.RolExamen;
import com.xpertiflow.evaluaciones.domain.enums.TipoParcial;
import com.xpertiflow.evaluaciones.domain.repository.BonificacionEstudianteRepository;
import com.xpertiflow.evaluaciones.domain.repository.LoteBonificacionRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class BonificacionExamenService {

    private static final BigDecimal CIEN = new BigDecimal("100");
    private static final BigDecimal PONDERACION_DEFECTO = new BigDecimal("30.00");

    private final LoteBonificacionRepository loteRepository;
    private final BonificacionEstudianteRepository bonificacionEstudianteRepository;

    public record BonoAcumulado(
            BigDecimal puntosPonderados,
            BigDecimal bonificacionSobre100,
            String motivos
    ) {}

    @Transactional(readOnly = true)
    public List<LoteBonificacionDto> listarLotes(String sedeCodigo, String carreraCodigo, String tipoParcial) {
        if (sedeCodigo == null || sedeCodigo.isBlank() || carreraCodigo == null || carreraCodigo.isBlank()) {
            return List.of();
        }
        List<LoteBonificacion> lotes;
        if (tipoParcial != null && !tipoParcial.isBlank() && !"TODOS".equalsIgnoreCase(tipoParcial)) {
            lotes = loteRepository.findBySedeCodigoIgnoreCaseAndCarreraCodigoIgnoreCaseAndTipoParcialIgnoreCaseOrderByCreadoEnDesc(
                    sedeCodigo.trim(), carreraCodigo.trim(), normalizarTipoParcial(tipoParcial));
        } else {
            lotes = loteRepository.findBySedeCodigoIgnoreCaseAndCarreraCodigoIgnoreCaseOrderByCreadoEnDesc(
                    sedeCodigo.trim(), carreraCodigo.trim());
        }
        return lotes.stream().map(l -> mapearLoteDto(l, 0)).toList();
    }

    @Transactional
    public LoteBonificacionDto importarLote(ImportarBonificacionesRequestDto request, String usuario) {
        String sede = request.getSedeCodigo().trim().toUpperCase(Locale.ROOT);
        String carrera = request.getCarreraCodigo().trim().toUpperCase(Locale.ROOT);
        String tipoParcial = normalizarTipoParcial(request.getTipoParcial());
        String motivo = request.getMotivo().trim();
        BigDecimal puntos = request.getPuntosPonderados().setScale(2, RoundingMode.HALF_UP);
        BigDecimal porcentaje = request.getPorcentajePonderacionExamen() != null
                ? request.getPorcentajePonderacionExamen().setScale(2, RoundingMode.HALF_UP)
                : PONDERACION_DEFECTO;

        if (puntos.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Los puntos ponderados deben ser mayores a cero.");
        }
        if (porcentaje.compareTo(BigDecimal.ZERO) <= 0 || porcentaje.compareTo(CIEN) > 0) {
            throw new IllegalArgumentException("El porcentaje de ponderación del examen debe estar entre 1 y 100.");
        }

        String actor = (usuario != null && !usuario.isBlank()) ? usuario.trim() : "SISTEMA";
        LoteBonificacion lote = LoteBonificacion.builder()
                .sedeCodigo(sede)
                .carreraCodigo(carrera)
                .tipoParcial(tipoParcial)
                .motivo(motivo)
                .puntosPonderados(puntos)
                .porcentajePonderacionExamen(porcentaje)
                .nombreArchivo(request.getNombreArchivo() != null ? request.getNombreArchivo().trim() : null)
                .activo(true)
                .creadoPor(actor)
                .build();

        Set<String> clavesUnicas = new HashSet<>();
        int duplicados = 0;
        List<BonificacionEstudiante> detalles = new ArrayList<>();
        for (BonificacionEstudianteInputDto item : request.getEstudiantes()) {
            if (item == null) {
                continue;
            }
            String materia = normalizarCodigo(item.getMateriaCodigo());
            String grupo = normalizarCodigo(item.getGrupo());
            String codigoEst = normalizarCodigoEstudiante(item.getCodigoEstudiante());
            if (materia.isBlank() || grupo.isBlank() || codigoEst.isBlank()) {
                continue;
            }
            String key = codigoEst + "|" + materia + "|" + grupo;
            if (!clavesUnicas.add(key)) {
                duplicados++;
                continue;
            }
            detalles.add(BonificacionEstudiante.builder()
                    .lote(lote)
                    .sedeCodigo(sede)
                    .carreraCodigo(carrera)
                    .tipoParcial(tipoParcial)
                    .materiaCodigo(materia)
                    .grupo(grupo)
                    .codigoEstudiante(codigoEst)
                    .nombreEstudiante(item.getNombreEstudiante() != null ? item.getNombreEstudiante().trim() : null)
                    .observacion(item.getObservacion() != null ? item.getObservacion().trim() : null)
                    .build());
        }

        if (detalles.isEmpty()) {
            throw new IllegalArgumentException("No se encontraron registros válidos con código de estudiante, sigla y grupo.");
        }

        lote.setEstudiantes(detalles);
        lote.setTotalEstudiantes(detalles.size());
        LoteBonificacion guardado = loteRepository.save(lote);

        log.info("Lote de bonificaciones #{} importado por {} (sede={}, carrera={}, parcial={}, motivo='{}', pts={}, alumnos={}, duplicados={})",
                guardado.getId(), actor, sede, carrera, tipoParcial, motivo, puntos, detalles.size(), duplicados);
        return mapearLoteDto(guardado, duplicados);
    }

    @Transactional(readOnly = true)
    public List<BonificacionEstudianteDetalleDto> listarEstudiantesPorLote(Long loteId) {
        if (!loteRepository.existsById(loteId)) {
            throw new IllegalArgumentException("Lote de bonificaciones no encontrado: " + loteId);
        }
        return bonificacionEstudianteRepository
                .findByLoteIdOrderByMateriaCodigoAscGrupoAscNombreEstudianteAsc(loteId)
                .stream()
                .map(b -> BonificacionEstudianteDetalleDto.builder()
                        .id(b.getId())
                        .codigoEstudiante(b.getCodigoEstudiante())
                        .nombreEstudiante(b.getNombreEstudiante())
                        .materiaCodigo(b.getMateriaCodigo())
                        .grupo(b.getGrupo())
                        .observacion(b.getObservacion())
                        .build())
                .toList();
    }

    @Transactional
    public LoteBonificacionDto anularLote(Long loteId, String usuario) {
        LoteBonificacion lote = loteRepository.findById(loteId)
                .orElseThrow(() -> new IllegalArgumentException("Lote de bonificaciones no encontrado: " + loteId));
        if (Boolean.FALSE.equals(lote.getActivo())) {
            return mapearLoteDto(lote, 0);
        }
        String actor = (usuario != null && !usuario.isBlank()) ? usuario.trim() : "SISTEMA";
        lote.setActivo(false);
        lote.setAnuladoPor(actor);
        lote.setAnuladoEn(LocalDateTime.now());
        LoteBonificacion guardado = loteRepository.save(lote);
        log.info("Lote de bonificaciones #{} anulado por {}", loteId, actor);
        return mapearLoteDto(guardado, 0);
    }

    @Transactional(readOnly = true)
    public Map<String, BonoAcumulado> obtenerMapaBonosPorRol(RolExamen rol) {
        if (rol == null || rol.getTipoParcial() == null) {
            return Map.of();
        }
        String tipoParcial = rol.getTipoParcial().name();
        List<BonificacionEstudiante> filas = bonificacionEstudianteRepository.findActivasByGrupo(
                normalizarCodigo(rol.getSedeCodigo()),
                normalizarCodigo(rol.getCarreraCodigo()),
                normalizarCodigo(rol.getMateriaCodigo()),
                normalizarCodigo(rol.getGrupo()),
                tipoParcial
        );
        if (filas == null || filas.isEmpty()) {
            return Map.of();
        }
        Map<String, List<BonificacionEstudiante>> porCodigo = filas.stream()
                .collect(Collectors.groupingBy(b -> normalizarCodigoEstudiante(b.getCodigoEstudiante()), LinkedHashMap::new, Collectors.toList()));

        Map<String, BonoAcumulado> resultado = new HashMap<>();
        for (Map.Entry<String, List<BonificacionEstudiante>> entry : porCodigo.entrySet()) {
            BigDecimal totalPuntos = BigDecimal.ZERO;
            BigDecimal totalSobre100 = BigDecimal.ZERO;
            List<String> motivos = new ArrayList<>();
            for (BonificacionEstudiante b : entry.getValue()) {
                LoteBonificacion l = b.getLote();
                if (l == null || l.getPuntosPonderados() == null) {
                    continue;
                }
                BigDecimal equiv = calcularEquivalenciaSobre100(l.getPuntosPonderados(), l.getPorcentajePonderacionExamen());
                totalPuntos = totalPuntos.add(l.getPuntosPonderados());
                totalSobre100 = totalSobre100.add(equiv);
                motivos.add(l.getMotivo() + " (+" + stripTrailingZerosPlain(l.getPuntosPonderados()) + " pts)");
            }
            if (totalPuntos.compareTo(BigDecimal.ZERO) > 0) {
                resultado.put(entry.getKey(), new BonoAcumulado(
                        totalPuntos.setScale(2, RoundingMode.HALF_UP),
                        totalSobre100.setScale(4, RoundingMode.HALF_UP),
                        String.join(" · ", motivos)
                ));
            }
        }
        return resultado;
    }

    @Transactional(readOnly = true)
    public Map<String, Integer> contarEstudiantesConBonoPorGrupo(String sedeCodigo, String carreraCodigo) {
        if (sedeCodigo == null || sedeCodigo.isBlank() || carreraCodigo == null || carreraCodigo.isBlank()) {
            return Map.of();
        }
        List<BonificacionEstudiante> filas = bonificacionEstudianteRepository.findActivasBySedeYCarrera(
                sedeCodigo.trim(), carreraCodigo.trim());
        if (filas == null || filas.isEmpty()) {
            return Map.of();
        }
        Map<String, Set<String>> agrupado = new HashMap<>();
        for (BonificacionEstudiante b : filas) {
            String key = normalizarCodigo(b.getMateriaCodigo()) + "|" + normalizarCodigo(b.getGrupo()) + "|" + normalizarTipoParcial(b.getTipoParcial());
            agrupado.computeIfAbsent(key, k -> new HashSet<>()).add(normalizarCodigoEstudiante(b.getCodigoEstudiante()));
        }
        Map<String, Integer> conteos = new HashMap<>();
        agrupado.forEach((k, v) -> conteos.put(k, v.size()));
        return conteos;
    }

    public static BigDecimal calcularEquivalenciaSobre100(BigDecimal puntosPonderados, BigDecimal porcentajeExamen) {
        if (puntosPonderados == null || puntosPonderados.compareTo(BigDecimal.ZERO) <= 0) {
            return BigDecimal.ZERO;
        }
        BigDecimal pct = (porcentajeExamen != null && porcentajeExamen.compareTo(BigDecimal.ZERO) > 0)
                ? porcentajeExamen
                : PONDERACION_DEFECTO;
        return puntosPonderados.multiply(CIEN).divide(pct, 4, RoundingMode.HALF_UP);
    }

    private LoteBonificacionDto mapearLoteDto(LoteBonificacion lote, int duplicadosOmitidos) {
        return LoteBonificacionDto.builder()
                .id(lote.getId())
                .sedeCodigo(lote.getSedeCodigo())
                .carreraCodigo(lote.getCarreraCodigo())
                .tipoParcial(lote.getTipoParcial())
                .motivo(lote.getMotivo())
                .puntosPonderados(lote.getPuntosPonderados())
                .porcentajePonderacionExamen(lote.getPorcentajePonderacionExamen())
                .equivalenciaSobre100(calcularEquivalenciaSobre100(lote.getPuntosPonderados(), lote.getPorcentajePonderacionExamen()))
                .nombreArchivo(lote.getNombreArchivo())
                .totalEstudiantes(lote.getTotalEstudiantes())
                .duplicadosOmitidos(duplicadosOmitidos)
                .activo(Boolean.TRUE.equals(lote.getActivo()))
                .creadoPor(lote.getCreadoPor())
                .creadoEn(lote.getCreadoEn())
                .anuladoPor(lote.getAnuladoPor())
                .anuladoEn(lote.getAnuladoEn())
                .build();
    }

    public static String normalizarTipoParcial(String tipoParcial) {
        if (tipoParcial == null || tipoParcial.isBlank()) {
            return TipoParcial.FINAL.name();
        }
        String v = tipoParcial.trim().toUpperCase(Locale.ROOT);
        if (v.contains("1P") || v.contains("PRIMER") || v.contains("1ER")) return TipoParcial.PRIMER_PARCIAL.name();
        if (v.contains("2P") || v.contains("SEGUNDO") || v.contains("2DO")) return TipoParcial.SEGUNDO_PARCIAL.name();
        if (v.contains("2I") || v.contains("SEGUNDA") || v.contains("INSTANCIA")) return TipoParcial.SEGUNDA_INSTANCIA.name();
        return TipoParcial.FINAL.name();
    }

    private String normalizarCodigo(String valor) {
        return valor == null ? "" : valor.trim().toUpperCase(Locale.ROOT);
    }

    private String normalizarCodigoEstudiante(String valor) {
        if (valor == null) return "";
        String trimmed = valor.trim();
        String digits = trimmed.replaceAll("\\D+", "");
        return digits.isBlank() ? trimmed.toUpperCase(Locale.ROOT) : digits;
    }

    private String stripTrailingZerosPlain(BigDecimal val) {
        return val.stripTrailingZeros().toPlainString();
    }
}
