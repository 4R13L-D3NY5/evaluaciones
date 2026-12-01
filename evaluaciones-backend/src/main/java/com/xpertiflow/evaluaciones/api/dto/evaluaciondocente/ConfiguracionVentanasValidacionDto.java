package com.xpertiflow.evaluaciones.api.dto.evaluaciondocente;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ConfiguracionVentanasValidacionDto {
    private Boolean validacionDirectorCarreraHabilitada;
    private Boolean validacionDirectorAcademicoHabilitada;
    private Boolean periodoEvaluacionDocenteAbierto;
}
