package com.xpertiflow.evaluaciones.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ReprogramacionProgramadaDto {

    private Long id;
    private String rolExamenId;
    private LocalDate fechaReprogramada;
    private String horario;
    private String aula;
    private String observacion;
    private String estado;
    private String programadoPor;
    private String jobGeneracionId;
    private LocalDateTime creadoEn;
    private LocalDateTime actualizadoEn;
    private List<EstudianteProgramadoItem> estudiantes;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class EstudianteProgramadoItem {
        private Long id;
        private String codigoEstudiante;
        private String nombreCompleto;
        private String motivo;
        private String estadoIndividual;
    }
}
