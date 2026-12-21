package com.xpertiflow.evaluaciones.api.dto.sincronizacion;

import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class BonificacionEstudianteInputDto {

    @NotBlank(message = "El código de materia (sigla) es obligatorio")
    private String materiaCodigo;

    @NotBlank(message = "El grupo teórico es obligatorio")
    private String grupo;

    @NotBlank(message = "El código del estudiante es obligatorio")
    private String codigoEstudiante;

    private String nombreEstudiante;
    private String observacion;
}
