package com.xpertiflow.evaluaciones.api.dto.sincronizacion;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class BonificacionEstudianteDetalleDto {

    private Long id;
    private String codigoEstudiante;
    private String nombreEstudiante;
    private String materiaCodigo;
    private String grupo;
    private String observacion;
}
