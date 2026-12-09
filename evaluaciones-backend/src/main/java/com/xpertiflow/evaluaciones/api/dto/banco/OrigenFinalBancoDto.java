package com.xpertiflow.evaluaciones.api.dto.banco;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class OrigenFinalBancoDto {
    private boolean esSegundaInstancia;
    private boolean finalEncontrado;
    private boolean finalSinCartilla;
    private boolean tieneBancoFinal;
    private String finalRolExamenId;
    private String finalGrupo;
    private Integer finalTotalPreguntas;
    private String mensaje;
}
