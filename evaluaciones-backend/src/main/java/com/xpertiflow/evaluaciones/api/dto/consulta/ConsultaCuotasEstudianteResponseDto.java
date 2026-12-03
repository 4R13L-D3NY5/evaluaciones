package com.xpertiflow.evaluaciones.api.dto.consulta;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ConsultaCuotasEstudianteResponseDto {

    private String codigoEstudiante;
    private String nombreCompleto;
    private String carrera;
    private String sede;
    private Integer cuotasCanceladas;
    private Integer totalCuotas;
    private String descripcionCuotas;
    private boolean habilitadoPrimerParcial;
    private boolean habilitadoSegundoParcial;
    private boolean habilitadoExamenFinal;
    private boolean tieneAutorizacionFinanciera;
    private String autorizacionMotivo;
    private String autorizacionVigencia;
    private Integer cuotaRequerida1P;
    private Integer cuotaRequerida2P;
    private Integer cuotaRequeridaFinal;
    private String origenDatos;
    private LocalDateTime fechaConsulta;
    private List<MateriaCuotaEstudianteDto> materias;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class MateriaCuotaEstudianteDto {
        private String rolExamenId;
        private String materiaCodigo;
        private String materiaNombre;
        private String grupo;
        private String docenteNombre;
        private String tipoParcial;
        private Integer cuotaRequerida;
        private boolean habilitado;
        private String estadoFlujo;
    }
}
