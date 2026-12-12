package com.xpertiflow.evaluaciones.api.controller;

import com.xpertiflow.evaluaciones.api.dto.GenerarCartillasOmrRequestDto;
import com.xpertiflow.evaluaciones.api.dto.LoteCartillasOmrResponseDto;
import com.xpertiflow.evaluaciones.api.dto.PreparacionCartillasOmrResponseDto;
import com.xpertiflow.evaluaciones.api.dto.SincronizacionNominaResponseDto;
import com.xpertiflow.evaluaciones.application.CartillaOmrService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/roles-examen/{rolExamenId}/cartillas")
@RequiredArgsConstructor
@Tag(name = "Cartillas OMR", description = "Lotes de cartillas OMR con datos preimpresos")
public class CartillaOmrController {

    private final CartillaOmrService cartillaOmrService;

    @GetMapping("/ultimo")
    @Operation(summary = "Obtener el último lote de cartillas del rol de examen")
    public ResponseEntity<LoteCartillasOmrResponseDto> obtenerUltimo(@PathVariable String rolExamenId) {
        return cartillaOmrService.obtenerUltimo(rolExamenId)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @GetMapping("/preparacion")
    @Operation(summary = "Obtener la nómina oficial para imprimir marcas OMR")
    public ResponseEntity<PreparacionCartillasOmrResponseDto> obtenerPreparacion(@PathVariable String rolExamenId) {
        return ResponseEntity.ok(cartillaOmrService.obtenerPreparacion(rolExamenId));
    }

    @PostMapping("/sincronizar-nomina")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES')")
    @Operation(summary = "Sincronizar la nómina oficial del grupo desde UNITEPC Gateway (Toma de grupos tardía)")
    public ResponseEntity<SincronizacionNominaResponseDto> sincronizarNomina(
            @PathVariable String rolExamenId,
            Authentication authentication) {
        String usuario = authentication != null ? authentication.getName() : "SISTEMA";
        return ResponseEntity.ok(cartillaOmrService.sincronizarNomina(rolExamenId, usuario));
    }

    @PostMapping(value = "/imprimir", produces = MediaType.APPLICATION_PDF_VALUE)
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES')")
    @Operation(summary = "Generar temporalmente las marcas OMR y devolverlas al navegador")
    public ResponseEntity<byte[]> imprimir(
            @PathVariable String rolExamenId,
            @RequestParam(required = false) String codigoEstudiante) {
        byte[] pdf = cartillaOmrService.generarPdfTemporal(rolExamenId, codigoEstudiante);
        String sufijo = (codigoEstudiante != null && !codigoEstudiante.isBlank()) ? "-" + codigoEstudiante.trim() : "";
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=marcas-omr-" + rolExamenId + sufijo + ".pdf")
                .contentType(MediaType.APPLICATION_PDF)
                .body(pdf);
    }

    @PostMapping(value = "/imprimir-lista", produces = MediaType.APPLICATION_PDF_VALUE)
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES')")
    @Operation(summary = "Generar temporalmente la lista de estudiantes y devolverla al navegador")
    public ResponseEntity<byte[]> imprimirLista(@PathVariable String rolExamenId) {
        byte[] pdf = cartillaOmrService.generarListaPdfTemporal(rolExamenId);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=lista-estudiantes-" + rolExamenId + ".pdf")
                .contentType(MediaType.APPLICATION_PDF)
                .body(pdf);
    }

    @PostMapping("/marcar-impreso")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES')")
    @Operation(summary = "Registrar la confirmación de impresión de marcas OMR")
    public ResponseEntity<PreparacionCartillasOmrResponseDto> marcarImpreso(@PathVariable String rolExamenId,
                                                                              @RequestBody(required = false) GenerarCartillasOmrRequestDto request,
                                                                              Authentication authentication) {
        return ResponseEntity.ok(cartillaOmrService.marcarImpresion(rolExamenId, authentication.getName()));
    }

    @PostMapping("/marcar-lista-impresa")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES')")
    @Operation(summary = "Registrar la confirmación de impresión de la lista de estudiantes")
    public ResponseEntity<PreparacionCartillasOmrResponseDto> marcarListaImpresa(@PathVariable String rolExamenId,
                                                                                   @RequestBody(required = false) GenerarCartillasOmrRequestDto request,
                                                                                   Authentication authentication) {
        return ResponseEntity.ok(cartillaOmrService.marcarListaImpresion(rolExamenId, authentication.getName()));
    }

    @PostMapping("/generar")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES')")
    @Operation(summary = "Generar un lote de cartillas OMR preimpresas")
    public ResponseEntity<LoteCartillasOmrResponseDto> generar(
            @PathVariable String rolExamenId,
            @RequestBody(required = false) GenerarCartillasOmrRequestDto request,
            Authentication authentication) {
        return ResponseEntity.status(HttpStatus.CREATED).body(
                cartillaOmrService.generar(rolExamenId, authentication.getName()));
    }

    @PostMapping("/lotes/{loteId}/marcar-impreso")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES')")
    @Operation(summary = "Confirmar la impresión de todo un lote de cartillas")
    public ResponseEntity<LoteCartillasOmrResponseDto> marcarImpreso(
            @PathVariable String rolExamenId,
            @PathVariable String loteId,
            @RequestBody(required = false) GenerarCartillasOmrRequestDto request,
            Authentication authentication) {
        return ResponseEntity.ok(cartillaOmrService.marcarImpreso(rolExamenId, loteId, authentication.getName()));
    }

    @PostMapping("/estudiantes/{codigoEstudiante}/generar-examen")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES')")
    @Operation(summary = "Generar examen individual personalizado para un estudiante rezagado")
    public ResponseEntity<PreparacionCartillasOmrResponseDto> generarExamenEstudiante(
            @PathVariable String rolExamenId,
            @PathVariable String codigoEstudiante,
            @RequestParam(required = false) String variante,
            Authentication authentication) {
        String usuario = authentication != null ? authentication.getName() : "SISTEMA";
        return ResponseEntity.ok(cartillaOmrService.generarExamenEstudiante(rolExamenId, codigoEstudiante, variante, usuario));
    }

    @PostMapping("/simular-rezagado")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Simular incorporación de un estudiante rezagado para pruebas locales")
    public ResponseEntity<PreparacionCartillasOmrResponseDto> simularRezagado(
            @PathVariable String rolExamenId,
            Authentication authentication) {
        String usuario = authentication != null ? authentication.getName() : "SISTEMA";
        return ResponseEntity.ok(cartillaOmrService.simularEstudianteRezagado(rolExamenId, usuario));
    }

    @GetMapping("/variantes-disponibles")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES')")
    @Operation(summary = "Obtener las letras de variantes disponibles en el examen oficial")
    public ResponseEntity<List<String>> obtenerVariantesDisponibles(@PathVariable String rolExamenId) {
        return ResponseEntity.ok(cartillaOmrService.obtenerVariantesDisponibles(rolExamenId));
    }
}
