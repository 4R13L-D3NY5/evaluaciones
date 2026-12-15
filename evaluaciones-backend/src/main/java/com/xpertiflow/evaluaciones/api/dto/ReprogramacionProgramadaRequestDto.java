package com.xpertiflow.evaluaciones.api.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDate;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ReprogramacionProgramadaRequestDto {

    @NotNull(message = "La fecha reprogramada es obligatoria.")
    private LocalDate fechaReprogramada;

    @NotBlank(message = "El horario es obligatorio.")
    @Size(max = 50, message = "El horario no puede superar los 50 caracteres.")
    private String horario;

    @Size(max = 50, message = "El aula no puede superar los 50 caracteres.")
    private String aula;

    @Size(max = 500, message = "La observación no puede superar los 500 caracteres.")
    private String observacion;

    @NotEmpty(message = "Debe seleccionar al menos un estudiante para el examen reprogramado.")
    @Valid
    private List<EstudianteSeleccionado> estudiantes;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class EstudianteSeleccionado {
        @NotBlank(message = "El código de estudiante es obligatorio.")
        @Size(max = 30)
        private String codigoEstudiante;

        @Size(max = 200)
        private String nombreCompleto;

        @Size(max = 255)
        private String motivo;
    }
}
