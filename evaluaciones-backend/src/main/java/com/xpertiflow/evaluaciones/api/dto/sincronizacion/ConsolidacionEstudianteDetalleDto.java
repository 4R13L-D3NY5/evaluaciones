package com.xpertiflow.evaluaciones.api.dto.sincronizacion;

import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;

@Data
@Builder
public class ConsolidacionEstudianteDetalleDto {
    private String codigoEstudiante;
    private String nombreCompleto;
    /** CUBIERTO | FALTANTE | SOBRANTE */
    private String estadoCruce;
    private BigDecimal notaSobre60;
    private BigDecimal notaSobre100;
    private Boolean esReprogramado;
    private String rolOrigenId;
    private String grupoOrigen;
    private String rolDestinoSugeridoId;
    private String grupoDestinoSugerido;
    private boolean tieneNotaDisponible;
    private String detalle;
}
