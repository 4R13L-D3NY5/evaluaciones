package com.xpertiflow.evaluaciones.api.dto.sincronizacion;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class LoteBonificacionDto {

    private Long id;
    private String sedeCodigo;
    private String carreraCodigo;
    private String tipoParcial;
    private String motivo;
    private BigDecimal puntosPonderados;
    private BigDecimal porcentajePonderacionExamen;
    private BigDecimal equivalenciaSobre100;
    private String nombreArchivo;
    private Integer totalEstudiantes;
    private Integer duplicadosOmitidos;
    private Boolean activo;
    private String creadoPor;
    private LocalDateTime creadoEn;
    private String anuladoPor;
    private LocalDateTime anuladoEn;
}
