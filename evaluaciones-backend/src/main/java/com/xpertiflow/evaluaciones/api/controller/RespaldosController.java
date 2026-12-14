package com.xpertiflow.evaluaciones.api.controller;

import com.xpertiflow.evaluaciones.api.dto.backup.ConfiguracionRespaldosRequestDto;
import com.xpertiflow.evaluaciones.api.dto.backup.ConfiguracionRespaldosResponseDto;
import com.xpertiflow.evaluaciones.api.dto.backup.RespaldoResponseDto;
import com.xpertiflow.evaluaciones.api.dto.backup.RestaurarRespaldoRequestDto;
import com.xpertiflow.evaluaciones.application.RespaldosService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/backups")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMINISTRADOR_SISTEMA')")
public class RespaldosController {
    private final RespaldosService service;

    @GetMapping("/config")
    public ResponseEntity<ConfiguracionRespaldosResponseDto> config() { return ResponseEntity.ok(service.obtenerConfiguracion()); }

    @PutMapping("/config")
    public ResponseEntity<ConfiguracionRespaldosResponseDto> actualizar(@Valid @RequestBody ConfiguracionRespaldosRequestDto request, org.springframework.security.core.Authentication auth, HttpServletRequest http) {
        return ResponseEntity.ok(service.actualizarConfiguracion(request, auth.getName(), http.getRemoteAddr()));
    }

    @GetMapping
    public ResponseEntity<List<RespaldoResponseDto>> listar() { return ResponseEntity.ok(service.listar()); }

    @PostMapping
    public ResponseEntity<RespaldoResponseDto> generar(org.springframework.security.core.Authentication auth, HttpServletRequest http) { return ResponseEntity.accepted().body(service.generarAhora(auth.getName(), http.getRemoteAddr())); }

    @PostMapping("/{id}/copy-external")
    public ResponseEntity<RespaldoResponseDto> copiar(@PathVariable String id, org.springframework.security.core.Authentication auth, HttpServletRequest http) { return ResponseEntity.accepted().body(service.copiarExterno(id, auth.getName(), http.getRemoteAddr())); }

    @PostMapping("/{id}/verify")
    public ResponseEntity<RespaldoResponseDto> verificar(@PathVariable String id, org.springframework.security.core.Authentication auth, HttpServletRequest http) { return ResponseEntity.accepted().body(service.verificar(id, auth.getName(), http.getRemoteAddr())); }

    @DeleteMapping("/{id}/local")
    public ResponseEntity<RespaldoResponseDto> eliminar(@PathVariable String id, org.springframework.security.core.Authentication auth, HttpServletRequest http) { return ResponseEntity.accepted().body(service.eliminarLocal(id, auth.getName(), http.getRemoteAddr())); }

    @PostMapping("/{id}/restore")
    public ResponseEntity<RespaldoResponseDto> restaurar(@PathVariable String id, @Valid @RequestBody RestaurarRespaldoRequestDto request, org.springframework.security.core.Authentication auth, HttpServletRequest http) { return ResponseEntity.accepted().body(service.restaurar(id, request, auth.getName(), http.getRemoteAddr())); }

    @GetMapping(value = "/{id}/dump", produces = MediaType.APPLICATION_OCTET_STREAM_VALUE)
    public ResponseEntity<Resource> descargarDump(@PathVariable String id) {
        Resource resource = service.descargarDump(id);
        ResponseEntity.BodyBuilder builder = ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"sea_evaluaciones_" + id + ".dump\"")
                .header(HttpHeaders.CACHE_CONTROL, "no-store, no-transform");
        try {
            long len = resource.contentLength();
            if (len >= 0) {
                builder.contentLength(len);
            }
        } catch (java.io.IOException ignored) {
        }
        return builder.body(resource);
    }

    @GetMapping("/{id}/dump/parts")
    public ResponseEntity<com.xpertiflow.evaluaciones.api.dto.backup.DumpPartsResponseDto> obtenerPartesDump(
            @PathVariable String id,
            @RequestParam(defaultValue = "500") int partSizeMb) {
        return ResponseEntity.ok(service.obtenerPartesDump(id, partSizeMb));
    }

    @GetMapping(value = "/{id}/dump/parts/{partNumber}", produces = MediaType.APPLICATION_OCTET_STREAM_VALUE)
    public ResponseEntity<Resource> descargarParteDump(
            @PathVariable String id,
            @PathVariable int partNumber,
            @RequestParam(defaultValue = "500") int partSizeMb) {
        RespaldosService.PartResource parte = service.descargarParteDump(id, partNumber, partSizeMb);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + parte.filename() + "\"")
                .header(HttpHeaders.CACHE_CONTROL, "no-store, no-transform")
                .contentLength(parte.sizeBytes())
                .body(parte.resource());
    }
}
