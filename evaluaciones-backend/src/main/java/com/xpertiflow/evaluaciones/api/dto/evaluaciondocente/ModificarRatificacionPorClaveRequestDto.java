package com.xpertiflow.evaluaciones.api.dto.evaluaciondocente;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ModificarRatificacionPorClaveRequestDto {

    @NotBlank(message = "La gestión es obligatoria")
    private String gestion;

    @NotBlank(message = "La sede es obligatoria")
    private String sedeCodigo;

    @NotBlank(message = "La carrera es obligatoria")
    private String carreraCodigo;

    @NotBlank(message = "La materia es obligatoria")
    private String materiaCodigo;

    private String grupoCodigo;
    private String docenteCi;

    @NotBlank(message = "El nuevo estado es obligatorio")
    @Pattern(regexp = "RATIFICADO|NO_RATIFICADO", message = "El estado debe ser RATIFICADO o NO_RATIFICADO")
    private String nuevoEstado;

    @NotBlank(message = "El motivo de la modificación es obligatorio")
    @Size(min = 5, max = 1000, message = "El motivo debe tener entre 5 y 1000 caracteres")
    private String motivo;
}
