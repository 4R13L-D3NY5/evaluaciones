package com.xpertiflow.evaluaciones.api.controller;

import com.xpertiflow.evaluaciones.api.dto.banco.BancoPreguntasResponseDto;
import com.xpertiflow.evaluaciones.api.dto.banco.CargaBancoResponseDto;
import com.xpertiflow.evaluaciones.api.dto.banco.DiagnosticoBancosResponseDto;
import com.xpertiflow.evaluaciones.api.dto.banco.OrigenFinalBancoDto;
import com.xpertiflow.evaluaciones.api.dto.banco.ReparacionBancosRequestDto;
import com.xpertiflow.evaluaciones.api.dto.banco.ReparacionBancosResponseDto;
import com.xpertiflow.evaluaciones.application.banco.BancoPreguntasService;
import com.xpertiflow.evaluaciones.application.banco.DiagnosticoBancosService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/bancos-preguntas")
@RequiredArgsConstructor
@Tag(name = "Banco de Preguntas", description = "Carga y validación de bancos de preguntas Excel")
public class BancoPreguntasController {

    private final BancoPreguntasService bancoPreguntasService;
    private final DiagnosticoBancosService diagnosticoBancosService;

    @GetMapping("/admin/diagnostico-cifrado")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA')")
    @Operation(summary = "Diagnóstico solo lectura de bancos cuyo cifrado AES-GCM no coincide con el rol actual")
    public ResponseEntity<DiagnosticoBancosResponseDto> diagnosticarCifrado() {
        return ResponseEntity.ok(diagnosticoBancosService.diagnosticar());
    }

    @GetMapping("/admin/diagnostico-cifrado/{rolExamenId}")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA')")
    @Operation(summary = "Diagnóstico solo lectura del cifrado AES-GCM para un examen específico")
    public ResponseEntity<DiagnosticoBancosResponseDto> diagnosticarCifradoPorRol(@PathVariable String rolExamenId) {
        return ResponseEntity.ok(diagnosticoBancosService.diagnosticarPorRol(rolExamenId));
    }

    @PostMapping("/admin/reparar-cifrado")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA')")
    @Operation(summary = "Re-cifra bancos recuperables usando su contexto previo y normaliza estado si corresponde")
    public ResponseEntity<ReparacionBancosResponseDto> repararCifrado(
            @RequestBody(required = false) ReparacionBancosRequestDto request,
            Authentication authentication) {
        return ResponseEntity.ok(diagnosticoBancosService.reparar(
                request != null ? request.getBancoIds() : null,
                authentication != null ? authentication.getName() : "ADMIN"));
    }

    @GetMapping("/{rolExamenId}")
    @PreAuthorize("@accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Obtener el banco de preguntas cargado para un rol de examen")
    public ResponseEntity<BancoPreguntasResponseDto> obtenerPorRol(@PathVariable String rolExamenId) {
        return ResponseEntity.ok(bancoPreguntasService.obtenerPorRolExamenId(rolExamenId));
    }

    @GetMapping("/{rolExamenId}/origen-final")
    @PreAuthorize("@accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Consultar si una 2da Instancia puede heredar el banco del Examen Final o requiere carga obligatoria")
    public ResponseEntity<OrigenFinalBancoDto> obtenerOrigenFinal(@PathVariable String rolExamenId) {
        return ResponseEntity.ok(bancoPreguntasService.obtenerOrigenFinalParaSegundaInstancia(rolExamenId));
    }

    @PostMapping("/{rolExamenId}/reutilizar-final")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES','DOCENTE') and @accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Clonar el banco de preguntas aprobado del Examen Final para la 2da Instancia")
    public ResponseEntity<CargaBancoResponseDto> reutilizarBancoFinal(
            @PathVariable String rolExamenId,
            Authentication authentication) {
        return ResponseEntity.ok(bancoPreguntasService.reutilizarBancoDesdeFinal(
                rolExamenId, authentication != null ? authentication.getName() : "SISTEMA"));
    }

    @PostMapping("/{rolExamenId}/upload")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DOCENTE') and @accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Cargar y validar banco de preguntas Excel por rol de examen")
    public ResponseEntity<CargaBancoResponseDto> uploadPorRol(
            @PathVariable String rolExamenId,
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "docenteAprobador", required = false) String docenteAprobador,
            Authentication authentication) {
        return ResponseEntity.ok(bancoPreguntasService.cargarDesdeExcel(
                rolExamenId, file, docenteAprobador, authentication.getName()));
    }

    @DeleteMapping("/{rolExamenId}")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DOCENTE') and @accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Eliminar el banco de preguntas cargado para un rol de examen")
    public ResponseEntity<Void> eliminarPorRol(
            @PathVariable String rolExamenId,
            @RequestParam("confirmacion") String confirmacion,
            @RequestParam(value = "usuario", required = false) String usuario,
            Authentication authentication) {
        bancoPreguntasService.eliminarPorRolExamenId(rolExamenId, confirmacion, authentication.getName());
        return ResponseEntity.noContent().build();
    }
}
