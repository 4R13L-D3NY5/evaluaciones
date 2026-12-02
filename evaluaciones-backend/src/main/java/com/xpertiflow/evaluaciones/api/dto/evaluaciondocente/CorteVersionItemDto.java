package com.xpertiflow.evaluaciones.api.dto.evaluaciondocente;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CorteVersionItemDto {
    private String materiaCodigo;
    private String materiaNombre;
    private String grupoCodigo;
    private Integer semestre;
    private String docenteCi;
    private String docenteNombre;
    private boolean materiaHabilitada;
    private boolean acefala;
    private boolean reasignadaAotraMateria;
    private String reasignadaDestinoTexto;
    private boolean esReasignacionMateria;
    private String reasignadaOrigenTexto;
    private BigDecimal notaFinal;
    private String estadoDefinitivo;
    private String validacionDirectorCarrera;
    private String validacionDirectorAcademico;
    private String validacionVicerrectorado;

    // Trazabilidad de cambios respecto a la versión anterior
    private boolean cambiado;
    private String tipoCambio; // LINEA_BASE, NUEVO, MODIFICADO, SIN_CAMBIOS
    private String detalleCambio;
}
