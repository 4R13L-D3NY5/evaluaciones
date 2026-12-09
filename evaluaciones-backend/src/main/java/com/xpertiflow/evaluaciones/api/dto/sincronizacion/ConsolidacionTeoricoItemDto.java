package com.xpertiflow.evaluaciones.api.dto.sincronizacion;

import lombok.Builder;
import lombok.Data;

import java.util.List;

@Data
@Builder
public class ConsolidacionTeoricoItemDto {
    private String rolTeoricoId;
    private String sedeCodigo;
    private String carreraCodigo;
    private String carreraNombre;
    private String materiaCodigo;
    private String materiaNombre;
    private String grupoTeorico;
    private String tipoParcial;
    private String estadoFlujoTeorico;
    private String modalidadTeorico;
    private int totalInscritosTeorico;
    private int totalNotasYaEnTeorico;
    /** EXACTO_1_A_1 | N_A_1_COMPLETO | CON_FALTANTES_O_SOBRANTES */
    private String casoConsolidacion;
    private int totalCubiertos;
    private int totalFaltantes;
    private int totalSobrantes;
    private List<ConsolidacionPracticoOrigenDto> practicosOrigen;
    private List<ConsolidacionEstudianteDetalleDto> detallesEstudiantes;
}
