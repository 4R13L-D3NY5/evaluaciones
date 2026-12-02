package com.xpertiflow.evaluaciones.application.evaluaciondocente;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.xpertiflow.evaluaciones.api.dto.evaluaciondocente.*;
import com.xpertiflow.evaluaciones.domain.entity.EvaluacionDocenteCorteVersion;
import com.xpertiflow.evaluaciones.domain.repository.EvaluacionDocenteCorteVersionRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class EvaluacionDocenteCorteService {

    private final EvaluacionDocenteCorteVersionRepository corteVersionRepository;
    private final EvaluacionDocenteReportesService reportesService;
    private final ObjectMapper objectMapper;

    @Transactional
    public Map<String, Object> cerrarPeriodoYGenerarCorte(CerrarPeriodoRequestDto dto, Authentication authentication) {
        if (authentication == null) {
            throw new AccessDeniedException("Usuario no autenticado");
        }

        // 1. Cerrar ventanas de validación de Director de Carrera y Dirección Académica
        ConfiguracionVentanasValidacionDto ventanas = reportesService.actualizarVentanasValidacion(
                ConfiguracionVentanasValidacionDto.builder()
                        .validacionDirectorCarreraHabilitada(false)
                        .validacionDirectorAcademicoHabilitada(false)
                        .build(),
                authentication
        );

        String gestion = dto.getGestion().trim();
        String sedeCodigo = dto.getSedeCodigo().trim();
        String carreraFiltro = (dto.getCarreraCodigo() != null && !dto.getCarreraCodigo().isBlank())
                ? dto.getCarreraCodigo().trim()
                : null;

        // 2. Obtener estado actual consolidado de las carreras evaluadas
        List<DocenteRatificacionMateriaDto> actual = reportesService.listarReporteRatificados(
                gestion, sedeCodigo, carreraFiltro, null
        );

        Map<String, List<DocenteRatificacionMateriaDto>> porCarrera = actual.stream()
                .filter(item -> item.getCarreraCodigo() != null && !item.getCarreraCodigo().isBlank())
                .collect(Collectors.groupingBy(
                        item -> item.getCarreraCodigo().trim().toUpperCase(),
                        LinkedHashMap::new,
                        Collectors.toList()
                ));

        List<CorteVersionResumenDto> versionesGeneradas = new ArrayList<>();
        int carrerasSinCambios = 0;

        for (Map.Entry<String, List<DocenteRatificacionMateriaDto>> entry : porCarrera.entrySet()) {
            String carreraCod = entry.getKey();
            List<DocenteRatificacionMateriaDto> itemsCarrera = entry.getValue();

            Optional<EvaluacionDocenteCorteVersion> prevOpt = corteVersionRepository
                    .findTopByGestionAndSedeCodigoAndCarreraCodigoOrderByVersionNumeroDesc(gestion, sedeCodigo, carreraCod);

            if (prevOpt.isEmpty()) {
                // v1: Línea base completa con todas las materias y grupos
                List<CorteVersionItemDto> snapshotV1 = itemsCarrera.stream()
                        .map(item -> toCorteItem(item, false, "LINEA_BASE", null))
                        .collect(Collectors.toList());

                EvaluacionDocenteCorteVersion saved = saveVersion(
                        gestion, sedeCodigo, carreraCod, carreraCod, 1,
                        snapshotV1.size(), 0, snapshotV1, authentication.getName()
                );
                versionesGeneradas.add(toResumenDto(saved));
            } else {
                EvaluacionDocenteCorteVersion prev = prevOpt.get();
                List<CorteVersionItemDto> prevItems = parseSnapshot(prev.getSnapshotJson());
                Map<String, CorteVersionItemDto> prevMap = new LinkedHashMap<>();
                for (CorteVersionItemDto p : prevItems) {
                    prevMap.put(itemKey(p.getMateriaCodigo(), p.getGrupoCodigo()), p);
                }

                List<CorteVersionItemDto> snapshotNext = new ArrayList<>();
                int modificadas = 0;

                for (DocenteRatificacionMateriaDto item : itemsCarrera) {
                    String key = itemKey(item.getMateriaCodigo(), item.getGrupoCodigo());
                    CorteVersionItemDto prevItem = prevMap.get(key);
                    CorteVersionItemDto currentItem = toCorteItem(item, false, "SIN_CAMBIOS", null);

                    if (prevItem == null) {
                        currentItem.setCambiado(true);
                        currentItem.setTipoCambio("NUEVO");
                        currentItem.setDetalleCambio("Nuevo grupo/materia agregado desde v" + prev.getVersionNumero());
                        modificadas++;
                    } else {
                        List<String> diffs = diffItems(prevItem, currentItem);
                        if (!diffs.isEmpty()) {
                            currentItem.setCambiado(true);
                            currentItem.setTipoCambio("MODIFICADO");
                            currentItem.setDetalleCambio(String.join("; ", diffs));
                            modificadas++;
                        }
                    }
                    snapshotNext.add(currentItem);
                }

                if (modificadas > 0) {
                    int nextVersion = prev.getVersionNumero() + 1;
                    EvaluacionDocenteCorteVersion saved = saveVersion(
                            gestion, sedeCodigo, carreraCod, carreraCod, nextVersion,
                            snapshotNext.size(), modificadas, snapshotNext, authentication.getName()
                    );
                    versionesGeneradas.add(toResumenDto(saved));
                } else {
                    carrerasSinCambios++;
                }
            }
        }

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("ventanas", ventanas);
        response.put("carrerasEvaluadas", porCarrera.size());
        response.put("versionesGeneradas", versionesGeneradas.size());
        response.put("carrerasSinCambios", carrerasSinCambios);
        response.put("versiones", versionesGeneradas);
        return response;
    }

    @Transactional(readOnly = true)
    public List<CorteVersionResumenDto> listarCortes(String gestion, String sedeCodigo, String carreraCodigo) {
        List<EvaluacionDocenteCorteVersion> lista = (carreraCodigo != null && !carreraCodigo.isBlank())
                ? corteVersionRepository.findByGestionAndSedeCodigoAndCarreraCodigoOrderByVersionNumeroDesc(
                        gestion.trim(), sedeCodigo.trim(), carreraCodigo.trim().toUpperCase())
                : corteVersionRepository.findByGestionAndSedeCodigoOrderByCarreraCodigoAscVersionNumeroDesc(
                        gestion.trim(), sedeCodigo.trim());

        return lista.stream().map(this::toResumenDto).collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public CorteVersionDetalleDto obtenerDetalleCorte(Long id) {
        EvaluacionDocenteCorteVersion entity = corteVersionRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Corte de versión no encontrado: " + id));
        return CorteVersionDetalleDto.builder()
                .resumen(toResumenDto(entity))
                .items(parseSnapshot(entity.getSnapshotJson()))
                .build();
    }

    @Transactional(readOnly = true)
    public byte[] exportarCorteExcel(Long id) {
        CorteVersionDetalleDto detalle = obtenerDetalleCorte(id);
        CorteVersionResumenDto res = detalle.getResumen();
        List<CorteVersionItemDto> items = detalle.getItems();

        try (Workbook wb = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            CellStyle hdrStyle = wb.createCellStyle();
            Font hdrFont = wb.createFont();
            hdrFont.setBold(true);
            hdrFont.setColor(IndexedColors.WHITE.getIndex());
            hdrStyle.setFont(hdrFont);
            hdrStyle.setFillForegroundColor(IndexedColors.INDIGO.getIndex());
            hdrStyle.setFillPattern(FillPatternType.SOLID_FOREGROUND);

            CellStyle warnStyle = wb.createCellStyle();
            warnStyle.setFillForegroundColor(IndexedColors.LIGHT_YELLOW.getIndex());
            warnStyle.setFillPattern(FillPatternType.SOLID_FOREGROUND);

            if (res.getVersionNumero() > 1) {
                List<CorteVersionItemDto> soloCambios = items.stream()
                        .filter(CorteVersionItemDto::isCambiado)
                        .collect(Collectors.toList());
                escribirHojaCorte(wb, "Cambios vs v" + (res.getVersionNumero() - 1), res, soloCambios, hdrStyle, warnStyle);
            }
            escribirHojaCorte(wb, "Estado Completo v" + res.getVersionNumero(), res, items, hdrStyle, warnStyle);

            wb.write(out);
            return out.toByteArray();
        } catch (Exception ex) {
            throw new IllegalStateException("Error al generar Excel del corte v" + res.getVersionNumero() + ": " + ex.getMessage(), ex);
        }
    }

    private void escribirHojaCorte(
            Workbook wb, String sheetName, CorteVersionResumenDto res, List<CorteVersionItemDto> rows,
            CellStyle hdrStyle, CellStyle warnStyle) {
        Sheet sheet = wb.createSheet(sheetName);
        Row title = sheet.createRow(0);
        title.createCell(0).setCellValue("CORTE v" + res.getVersionNumero() + " - " + res.getCarreraCodigo() + " (" + res.getSedeCodigo() + " / " + res.getGestion() + ")");
        Row sub = sheet.createRow(1);
        String fechaFmt = res.getFechaCorte() != null ? res.getFechaCorte().format(DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm")) : "";
        sub.createCell(0).setCellValue("Generado por: " + (res.getGeneradoPor() != null ? res.getGeneradoPor() : "-") + " | Fecha: " + fechaFmt + " | Modificadas: " + res.getMateriasModificadas() + " de " + res.getTotalMaterias());

        String[] cols = {
                "N°", "Código", "Asignatura", "Grupo", "Semestre",
                "Docente", "CI", "Habilitada", "Acéfala", "Nota Final", "Estado",
                "Val. Dir. Carrera", "Val. Dir. Académica", "Val. Vicerrectorado",
                "Cambio v" + res.getVersionNumero(), "Detalle del Cambio"
        };
        Row hdr = sheet.createRow(3);
        for (int i = 0; i < cols.length; i++) {
            Cell c = hdr.createCell(i);
            c.setCellValue(cols[i]);
            c.setCellStyle(hdrStyle);
        }

        int rIdx = 4;
        int n = 1;
        for (CorteVersionItemDto item : rows) {
            Row r = sheet.createRow(rIdx++);
            r.createCell(0).setCellValue(n++);
            r.createCell(1).setCellValue(ns(item.getMateriaCodigo()));
            r.createCell(2).setCellValue(ns(item.getMateriaNombre()));
            r.createCell(3).setCellValue(ns(item.getGrupoCodigo()));
            r.createCell(4).setCellValue(item.getSemestre() != null ? item.getSemestre() : 0);
            r.createCell(5).setCellValue(ns(item.getDocenteNombre()));
            r.createCell(6).setCellValue(ns(item.getDocenteCi()));
            r.createCell(7).setCellValue(item.isMateriaHabilitada() ? "HABILITADA" : "DESHABILITADA");
            r.createCell(8).setCellValue(item.isAcefala() ? "SI" : "NO");
            r.createCell(9).setCellValue(item.getNotaFinal() != null ? item.getNotaFinal().doubleValue() : 0.0);
            r.createCell(10).setCellValue(ns(item.getEstadoDefinitivo()));
            r.createCell(11).setCellValue(ns(item.getValidacionDirectorCarrera()));
            r.createCell(12).setCellValue(ns(item.getValidacionDirectorAcademico()));
            r.createCell(13).setCellValue(ns(item.getValidacionVicerrectorado()));
            r.createCell(14).setCellValue(ns(item.getTipoCambio()));
            r.createCell(15).setCellValue(ns(item.getDetalleCambio()));
            if (item.isCambiado()) {
                for (int i = 0; i < cols.length; i++) {
                    r.getCell(i).setCellStyle(warnStyle);
                }
            }
        }
        for (int i = 0; i < cols.length; i++) {
            sheet.autoSizeColumn(i);
        }
    }

    private EvaluacionDocenteCorteVersion saveVersion(
            String gestion, String sedeCodigo, String carreraCod, String carreraNombre,
            int versionNumero, int totalMaterias, int modificadas,
            List<CorteVersionItemDto> items, String usuario) {
        try {
            String json = objectMapper.writeValueAsString(items);
            EvaluacionDocenteCorteVersion entity = EvaluacionDocenteCorteVersion.builder()
                    .gestion(gestion)
                    .sedeCodigo(sedeCodigo)
                    .carreraCodigo(carreraCod)
                    .carreraNombre(carreraNombre)
                    .versionNumero(versionNumero)
                    .totalMaterias(totalMaterias)
                    .materiasModificadas(modificadas)
                    .snapshotJson(json)
                    .generadoPor(usuario)
                    .fechaCorte(LocalDateTime.now())
                    .build();
            return corteVersionRepository.save(entity);
        } catch (Exception ex) {
            throw new IllegalStateException("No se pudo serializar el snapshot del corte: " + ex.getMessage(), ex);
        }
    }

    private List<CorteVersionItemDto> parseSnapshot(String json) {
        try {
            return objectMapper.readValue(json, new TypeReference<List<CorteVersionItemDto>>() {});
        } catch (Exception ex) {
            log.warn("Error deserializando snapshotJson: {}", ex.getMessage());
            return Collections.emptyList();
        }
    }

    private CorteVersionItemDto toCorteItem(
            DocenteRatificacionMateriaDto dto, boolean cambiado, String tipoCambio, String detalleCambio) {
        return CorteVersionItemDto.builder()
                .materiaCodigo(dto.getMateriaCodigo())
                .materiaNombre(dto.getMateriaNombre())
                .grupoCodigo(dto.getGrupoCodigo())
                .semestre(dto.getSemestre())
                .docenteCi(ns(dto.getDocenteCi()))
                .docenteNombre(ns(dto.getDocenteNombre()))
                .materiaHabilitada(dto.isMateriaHabilitada())
                .acefala(dto.isAcefala())
                .reasignadaAotraMateria(dto.isReasignadaAotraMateria())
                .reasignadaDestinoTexto(dto.getReasignadaDestinoTexto())
                .esReasignacionMateria(dto.isEsReasignacionMateria())
                .reasignadaOrigenTexto(dto.getReasignadaOrigenTexto())
                .notaFinal(dto.getNotaFinal() != null ? dto.getNotaFinal().setScale(1, RoundingMode.HALF_UP) : BigDecimal.ZERO)
                .estadoDefinitivo(ns(dto.getEstadoDefinitivo()))
                .validacionDirectorCarrera(valEstado(dto.getValidacionDirectorCarrera()))
                .validacionDirectorAcademico(valEstado(dto.getValidacionDirectorAcademico()))
                .validacionVicerrectorado(valEstado(dto.getValidacionVicerrectorado()))
                .cambiado(cambiado)
                .tipoCambio(tipoCambio)
                .detalleCambio(detalleCambio)
                .build();
    }

    private List<String> diffItems(CorteVersionItemDto prev, CorteVersionItemDto curr) {
        List<String> diffs = new ArrayList<>();
        if (!ns(prev.getDocenteCi()).equalsIgnoreCase(ns(curr.getDocenteCi()))
                || !ns(prev.getDocenteNombre()).equalsIgnoreCase(ns(curr.getDocenteNombre()))) {
            diffs.add("Docente: " + ns(prev.getDocenteNombre()) + " -> " + ns(curr.getDocenteNombre()));
        }
        if (prev.isMateriaHabilitada() != curr.isMateriaHabilitada()) {
            diffs.add("Habilitación: " + (prev.isMateriaHabilitada() ? "Habilitada" : "Deshabilitada")
                    + " -> " + (curr.isMateriaHabilitada() ? "Habilitada" : "Deshabilitada"));
        }
        if (prev.isAcefala() != curr.isAcefala()) {
            diffs.add("Acéfala: " + (prev.isAcefala() ? "SI" : "NO") + " -> " + (curr.isAcefala() ? "SI" : "NO"));
        }
        if (!ns(prev.getEstadoDefinitivo()).equalsIgnoreCase(ns(curr.getEstadoDefinitivo()))) {
            diffs.add("Estado: " + ns(prev.getEstadoDefinitivo()) + " -> " + ns(curr.getEstadoDefinitivo()));
        }
        BigDecimal pNota = prev.getNotaFinal() != null ? prev.getNotaFinal().setScale(1, RoundingMode.HALF_UP) : BigDecimal.ZERO;
        BigDecimal cNota = curr.getNotaFinal() != null ? curr.getNotaFinal().setScale(1, RoundingMode.HALF_UP) : BigDecimal.ZERO;
        if (pNota.compareTo(cNota) != 0) {
            diffs.add("Nota: " + pNota + " -> " + cNota);
        }
        if (!ns(prev.getValidacionDirectorCarrera()).equalsIgnoreCase(ns(curr.getValidacionDirectorCarrera()))) {
            diffs.add("Val. Dir. Carrera: " + ns(prev.getValidacionDirectorCarrera()) + " -> " + ns(curr.getValidacionDirectorCarrera()));
        }
        if (!ns(prev.getValidacionDirectorAcademico()).equalsIgnoreCase(ns(curr.getValidacionDirectorAcademico()))) {
            diffs.add("Val. Dir. Académica: " + ns(prev.getValidacionDirectorAcademico()) + " -> " + ns(curr.getValidacionDirectorAcademico()));
        }
        if (!ns(prev.getValidacionVicerrectorado()).equalsIgnoreCase(ns(curr.getValidacionVicerrectorado()))) {
            diffs.add("Val. Vicerrectorado: " + ns(prev.getValidacionVicerrectorado()) + " -> " + ns(curr.getValidacionVicerrectorado()));
        }
        return diffs;
    }

    private CorteVersionResumenDto toResumenDto(EvaluacionDocenteCorteVersion e) {
        return CorteVersionResumenDto.builder()
                .id(e.getId())
                .gestion(e.getGestion())
                .sedeCodigo(e.getSedeCodigo())
                .carreraCodigo(e.getCarreraCodigo())
                .carreraNombre(e.getCarreraNombre())
                .versionNumero(e.getVersionNumero())
                .totalMaterias(e.getTotalMaterias())
                .materiasModificadas(e.getMateriasModificadas())
                .generadoPor(e.getGeneradoPor())
                .fechaCorte(e.getFechaCorte())
                .build();
    }

    private String itemKey(String materiaCodigo, String grupoCodigo) {
        return ns(materiaCodigo).toUpperCase() + "::" + ns(grupoCodigo).toUpperCase();
    }

    private String valEstado(ValidacionRolDto v) {
        return (v != null && v.getEstado() != null) ? v.getEstado().trim().toUpperCase() : "PENDIENTE";
    }

    private String ns(String s) {
        return s != null ? s.trim() : "";
    }
}
