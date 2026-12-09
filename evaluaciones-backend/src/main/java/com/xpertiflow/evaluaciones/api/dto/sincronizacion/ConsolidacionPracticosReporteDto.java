package com.xpertiflow.evaluaciones.api.dto.sincronizacion;

import lombok.Builder;
import lombok.Data;

import java.util.List;

@Data
@Builder
public class ConsolidacionPracticosReporteDto {
    private String sedeCodigo;
    private String carreraCodigo;
    private String tipoParcial;
    private int totalTeoricosAnalizados;
    private int totalExactos1a1;
    private int totalNa1Completos;
    private int totalConDiscrepancias;
    private List<ConsolidacionTeoricoItemDto> items;
}
