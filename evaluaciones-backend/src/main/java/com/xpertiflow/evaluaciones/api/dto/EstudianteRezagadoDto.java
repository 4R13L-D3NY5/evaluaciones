package com.xpertiflow.evaluaciones.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class EstudianteRezagadoDto {

    private String codigoEstudiante;
    private String nombreCompleto;
    private String origen; // ESCRITO_REZAGADO | ORAL_REPROGRAMADO
    private String letraVariante;
    private LocalDateTime fechaGeneracionRezagado;
    private String generadoPor;
    private LocalDate fechaExamenReprogramado;
    private String motivoReprogramacion;
    private BigDecimal notaSobre60;
    private BigDecimal notaSobre100;
    private String estadoCalificacion; // APROBADO | REPROBADO | ANULADO | PENDIENTE
    private Boolean sincronizadoSea;
    private String cuadernilloPdfPath;
    private LocalDate fechaProgramada;
    private String horarioProgramado;
    private String estadoAgenda;
}
