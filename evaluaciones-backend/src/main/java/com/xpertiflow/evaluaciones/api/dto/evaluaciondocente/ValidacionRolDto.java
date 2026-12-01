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
public class ValidacionRolDto {
    private Long id;
    private String nivelRol; // 'DIRECTOR_CARRERA', 'DIRECTOR_ACADEMICO', 'VICERRECTOR_INSTITUCIONAL'
    private String estado;   // 'VALIDADO' o 'OBSERVADO'
    private String observacion;
    private String adjuntoPdfNombre;
    private String adjuntoPdfUrl;
    private Long adjuntoPdfTamanoBytes;
    private String usuarioNombre;
    private LocalDateTime actualizadoEn;
}
