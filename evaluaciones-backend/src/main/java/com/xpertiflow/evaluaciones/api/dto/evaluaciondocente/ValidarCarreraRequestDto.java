package com.xpertiflow.evaluaciones.api.dto.evaluaciondocente;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ValidarCarreraRequestDto {

    @NotBlank(message = "La gestión es obligatoria")
    private String gestion;

    @NotBlank(message = "El código de sede es obligatorio")
    private String sedeCodigo;

    @NotBlank(message = "El código de carrera es obligatorio")
    private String carreraCodigo;

    @NotBlank(message = "El nivel de rol es obligatorio")
    private String nivelRol; // DIRECTOR_CARRERA, DIRECTOR_ACADEMICO, VICERRECTOR_INSTITUCIONAL

    @NotEmpty(message = "Debe incluir al menos una asignatura para validar")
    private List<ItemValidarDto> items;

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ItemValidarDto {
        private String materiaCodigo;
        private String materiaNombre;
        private String grupoCodigo;
        private String docenteCi;
        private String docenteNombre;
        private Integer semestre;
        private String syllabusCourseId;
        private String tipoGrupo;
        private Boolean pasarAAcefala;
    }
}
