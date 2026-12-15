package com.xpertiflow.evaluaciones.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class EstudianteReprogramableDto {

    private String codigoEstudiante;
    private String nombreCompleto;
    private String letraVariante;
    private String estadoExamen; // SIN_NOTA | AUSENTE | APROBADO | REPROBADO | ANULADO | REPROGRAMADO
    private BigDecimal notaSobre100;
    private boolean yaAgendado;
    private boolean yaRezagado;
}
