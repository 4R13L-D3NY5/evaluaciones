package com.xpertiflow.evaluaciones.api.dto.sincronizacion;

import lombok.Builder;
import lombok.Data;

@Data
@Builder
public class ConsolidacionPracticoOrigenDto {
    private String rolPracticoId;
    private String grupo;
    private String seaGroupId;
    private String modalidad;
    private int totalInscritos;
    private int totalCalificados;
    private int coincidenConTeorico;
}
