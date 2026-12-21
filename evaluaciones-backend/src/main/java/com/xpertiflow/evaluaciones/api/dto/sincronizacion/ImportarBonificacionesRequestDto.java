package com.xpertiflow.evaluaciones.api.dto.sincronizacion;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ImportarBonificacionesRequestDto {

    @NotBlank(message = "El código de sede es obligatorio")
    private String sedeCodigo;

    @NotBlank(message = "El código de carrera es obligatorio")
    private String carreraCodigo;

    @Builder.Default
    private String tipoParcial = "FINAL";

    @NotBlank(message = "El motivo (nombre del taller/congreso) es obligatorio")
    private String motivo;

    @NotNull(message = "Los puntos ponderados son obligatorios")
    @DecimalMin(value = "0.01", message = "Los puntos ponderados deben ser mayores a 0")
    @DecimalMax(value = "30.00", message = "Los puntos ponderados no pueden superar 30")
    private BigDecimal puntosPonderados;

    @Builder.Default
    @DecimalMin(value = "1.00", message = "El porcentaje de ponderación debe ser mayor o igual a 1")
    @DecimalMax(value = "100.00", message = "El porcentaje de ponderación no puede superar 100")
    private BigDecimal porcentajePonderacionExamen = new BigDecimal("30.00");

    private String nombreArchivo;

    @NotEmpty(message = "Debe incluir al menos un estudiante válido para importar")
    @Valid
    private List<BonificacionEstudianteInputDto> estudiantes;
}
