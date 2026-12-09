package com.xpertiflow.evaluaciones.api.dto.banco;

import lombok.Builder;
import lombok.Data;

@Data
@Builder
public class DiagnosticoBancoItemDto {
    private String bancoId;
    private String rolExamenId;
    private String sedeCodigo;
    private String sedeNombre;
    private String carreraNombre;
    private String materiaCodigo;
    private String materiaNombre;
    private String grupo;
    private String tipoParcial;
    private String fechaDisplay;
    private String estadoFlujo;
    private String estadoVerificacion;
    private boolean recuperable;
    private String rolExamenIdOrigen;
    private String sedeOrigen;
    private String carreraOrigen;
    private String materiaCodigoBanco;
    private String materiaNombreBanco;
    private String grupoBanco;
    private String docenteRolActual;
    private String docenteBanco;
    private String alertaCoincidencia;
    private String detalleError;
}
