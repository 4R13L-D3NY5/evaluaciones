package com.xpertiflow.evaluaciones.api.dto.evaluaciondocente;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CorteVersionResumenDto {
    private Long id;
    private String gestion;
    private String sedeCodigo;
    private String carreraCodigo;
    private String carreraNombre;
    private Integer versionNumero;
    private Integer totalMaterias;
    private Integer materiasModificadas;
    private String generadoPor;
    private LocalDateTime fechaCorte;
}
