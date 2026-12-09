package com.xpertiflow.evaluaciones.application.banco;

import com.xpertiflow.evaluaciones.api.dto.banco.DiagnosticoBancoItemDto;
import com.xpertiflow.evaluaciones.api.dto.banco.DiagnosticoBancosResponseDto;
import com.xpertiflow.evaluaciones.api.dto.banco.ReparacionBancosResponseDto;
import com.xpertiflow.evaluaciones.domain.entity.AuditoriaEvaluacion;
import com.xpertiflow.evaluaciones.domain.entity.BancoPreguntas;
import com.xpertiflow.evaluaciones.domain.entity.RolExamen;
import com.xpertiflow.evaluaciones.domain.entity.VerificacionExamen;
import com.xpertiflow.evaluaciones.domain.enums.EstadoFlujo;
import com.xpertiflow.evaluaciones.domain.repository.AuditoriaEvaluacionRepository;
import com.xpertiflow.evaluaciones.domain.repository.BancoPreguntasRepository;
import com.xpertiflow.evaluaciones.domain.repository.RolExamenRepository;
import com.xpertiflow.evaluaciones.domain.repository.VerificacionExamenRepository;
import com.xpertiflow.evaluaciones.security.BancoCifradoService;
import com.xpertiflow.evaluaciones.security.BancoEncryptedPayload;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Herramienta administrativa de diagnóstico y reparación controlada para bancos
 * cuyo contexto AES-GCM quedó desalineado tras una transferencia entre roles.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class DiagnosticoBancosService {

    private final RolExamenRepository rolRepository;
    private final BancoPreguntasRepository bancoRepository;
    private final VerificacionExamenRepository verificacionRepository;
    private final AuditoriaEvaluacionRepository auditoriaRepository;
    private final BancoCifradoService cifradoService;

    @Transactional(readOnly = true)
    public DiagnosticoBancosResponseDto diagnosticarPorRol(String rolExamenId) {
        RolExamen rol = rolRepository.findById(rolExamenId)
                .orElseThrow(() -> new IllegalArgumentException("Rol de examen no encontrado: " + rolExamenId));
        BancoPreguntas banco = bancoRepository.findTopByRolExamenIdOrderByFechaAprobacionDesc(rolExamenId)
                .orElse(null);

        if (banco == null || banco.getContenidoCifrado() == null || banco.getContenidoCifrado().isBlank()) {
            return DiagnosticoBancosResponseDto.builder()
                    .totalEscaneados(0)
                    .totalAfectados(0)
                    .totalRecuperables(0)
                    .items(List.of())
                    .build();
        }

        VerificacionExamen verif = verificacionRepository.findByRolExamenId(rolExamenId).orElse(null);
        DiagnosticoBancoItemDto afectado = evaluarBanco(banco, rol, verif);
        List<DiagnosticoBancoItemDto> items = afectado != null ? List.of(afectado) : List.of();
        int recuperables = (afectado != null && afectado.isRecuperable()) ? 1 : 0;

        return DiagnosticoBancosResponseDto.builder()
                .totalEscaneados(1)
                .totalAfectados(items.size())
                .totalRecuperables(recuperables)
                .items(items)
                .build();
    }

    @Transactional(readOnly = true)
    public DiagnosticoBancosResponseDto diagnosticar() {
        List<RolExamen> rolesActivos = new ArrayList<>();
        rolesActivos.addAll(rolRepository.findByEstadoFlujo(EstadoFlujo.PROGRAMADO));
        rolesActivos.addAll(rolRepository.findByEstadoFlujo(EstadoFlujo.VALIDADO));

        if (rolesActivos.isEmpty()) {
            return DiagnosticoBancosResponseDto.builder()
                    .totalEscaneados(0)
                    .totalAfectados(0)
                    .totalRecuperables(0)
                    .items(List.of())
                    .build();
        }

        Map<String, RolExamen> rolPorId = rolesActivos.stream()
                .collect(Collectors.toMap(RolExamen::getId, r -> r, (a, b) -> a));

        List<BancoPreguntas> bancos = bancoRepository.findByRolExamenIdIn(rolPorId.keySet());
        Map<String, VerificacionExamen> verifPorRol = verificacionRepository.findByRolExamenIdIn(rolPorId.keySet())
                .stream()
                .collect(Collectors.toMap(VerificacionExamen::getRolExamenId, v -> v, (a, b) -> a));

        List<DiagnosticoBancoItemDto> afectados = new ArrayList<>();
        int escaneados = 0;

        for (BancoPreguntas banco : bancos) {
            if (banco.getContenidoCifrado() == null || banco.getContenidoCifrado().isBlank()) {
                continue;
            }
            RolExamen rol = rolPorId.get(banco.getRolExamenId());
            if (rol == null) {
                continue;
            }
            escaneados++;
            DiagnosticoBancoItemDto afectado = evaluarBanco(banco, rol, verifPorRol.get(rol.getId()));
            if (afectado != null) {
                afectados.add(afectado);
            }
        }

        int recuperables = (int) afectados.stream().filter(DiagnosticoBancoItemDto::isRecuperable).count();
        return DiagnosticoBancosResponseDto.builder()
                .totalEscaneados(escaneados)
                .totalAfectados(afectados.size())
                .totalRecuperables(recuperables)
                .items(afectados)
                .build();
    }

    @Transactional
    public ReparacionBancosResponseDto reparar(List<String> bancoIds, String usuario) {
        DiagnosticoBancosResponseDto diagnostico = diagnosticar();
        Set<String> filtro = (bancoIds == null || bancoIds.isEmpty())
                ? null
                : new HashSet<>(bancoIds);

        int reparados = 0;
        int omitidos = 0;
        List<String> errores = new ArrayList<>();
        List<String> detalles = new ArrayList<>();
        String actor = (usuario == null || usuario.isBlank()) ? "ADMIN" : usuario;

        for (DiagnosticoBancoItemDto item : diagnostico.getItems()) {
            if (filtro != null && !filtro.contains(item.getBancoId())) {
                continue;
            }
            if (!item.isRecuperable() || item.getRolExamenIdOrigen() == null) {
                omitidos++;
                errores.add(item.getMateriaCodigo() + " (" + item.getSedeCodigo() + " " + item.getGrupo()
                        + "): no se encontró contexto de cifrado recuperable; requiere resubida del docente.");
                continue;
            }
            try {
                BancoPreguntas banco = bancoRepository.findById(item.getBancoId())
                        .orElseThrow(() -> new IllegalStateException("Banco no encontrado: " + item.getBancoId()));
                RolExamen rol = rolRepository.findById(item.getRolExamenId())
                        .orElseThrow(() -> new IllegalStateException("Rol no encontrado: " + item.getRolExamenId()));

                BancoEncryptedPayload payload = construirPayload(banco);
                String contextoViejo = contextoBanco(banco.getId(), item.getRolExamenIdOrigen());
                String plaintext = cifradoService.descifrarTexto(payload, contextoViejo);

                String contextoNuevo = contextoBanco(banco.getId(), banco.getRolExamenId());
                BancoEncryptedPayload reenc = cifradoService.cifrarTexto(plaintext, contextoNuevo);

                banco.setContenidoCifrado(reenc.getCiphertext());
                banco.setContenidoNonce(reenc.getNonce());
                banco.setContenidoDekEnvuelta(reenc.getWrappedDataKey());
                banco.setContenidoKekReferencia(reenc.getKeyReference());
                banco.setContenidoKekVersion(reenc.getKeyVersion());
                banco.setContenidoAlgoritmo(reenc.getAlgorithm());
                bancoRepository.save(banco);

                String estadoPrevio = rol.getEstadoFlujo() != null ? rol.getEstadoFlujo().getValor() : "PROGRAMADO";
                if (rol.getEstadoFlujo() == EstadoFlujo.PROGRAMADO) {
                    rol.setEstadoFlujo(EstadoFlujo.VALIDADO);
                    if (rol.getHashEncriptacion() == null || rol.getHashEncriptacion().isBlank()) {
                        rol.setHashEncriptacion(banco.getHashSha256Integridad());
                    }
                    if (rol.getFechaValidacion() == null) {
                        rol.setFechaValidacion(LocalDateTime.now());
                    }
                    rolRepository.save(rol);
                }

                auditoriaRepository.save(AuditoriaEvaluacion.builder()
                        .rolExamen(rol)
                        .etapaOrigen(estadoPrevio)
                        .etapaDestino(rol.getEstadoFlujo().getValor())
                        .accion("REPARACION_CIFRADO_BANCO_ADMIN")
                        .usuario(actor)
                        .ipOrigen("127.0.0.1")
                        .detallesJson("Re-cifrado de banco " + banco.getId()
                                + " desde contexto previo " + item.getRolExamenIdOrigen()
                                + " hacia " + banco.getRolExamenId())
                        .build());

                reparados++;
                detalles.add(item.getSedeCodigo() + " · " + item.getMateriaCodigo() + " (" + item.getGrupo()
                        + "): re-cifrado OK (" + estadoPrevio + " -> " + rol.getEstadoFlujo().getValor() + ")");
            } catch (Exception ex) {
                log.error("Error reparando banco {}", item.getBancoId(), ex);
                errores.add(item.getMateriaCodigo() + " (" + item.getSedeCodigo() + "): " + ex.getMessage());
            }
        }

        return ReparacionBancosResponseDto.builder()
                .reparados(reparados)
                .omitidos(omitidos)
                .errores(errores)
                .detalles(detalles)
                .build();
    }

    private DiagnosticoBancoItemDto evaluarBanco(BancoPreguntas banco, RolExamen rol, VerificacionExamen verif) {
        BancoEncryptedPayload payload = construirPayload(banco);
        String contextoActual = contextoBanco(banco.getId(), banco.getRolExamenId());
        try {
            cifradoService.descifrarTexto(payload, contextoActual);
            return null;
        } catch (RuntimeException ex) {
            RolExamen rolOrigen = buscarRolOrigenDescifrable(banco, rol, payload);
            String alerta = construirAlertaCoincidencia(rol, banco, rolOrigen);
            return DiagnosticoBancoItemDto.builder()
                    .bancoId(banco.getId())
                    .rolExamenId(rol.getId())
                    .sedeCodigo(rol.getSedeCodigo())
                    .sedeNombre(rol.getSedeNombre())
                    .carreraNombre(rol.getCarreraNombre())
                    .materiaCodigo(rol.getMateriaCodigo())
                    .materiaNombre(rol.getMateriaNombre())
                    .grupo(rol.getGrupo())
                    .tipoParcial(rol.getTipoParcial() != null ? rol.getTipoParcial().getValor() : "")
                    .fechaDisplay(rol.getFechaDisplay())
                    .estadoFlujo(rol.getEstadoFlujo() != null ? rol.getEstadoFlujo().getValor() : "")
                    .estadoVerificacion(verif != null ? verif.getEstado() : null)
                    .recuperable(rolOrigen != null)
                    .rolExamenIdOrigen(rolOrigen != null ? rolOrigen.getId() : null)
                    .sedeOrigen(rolOrigen != null ? rolOrigen.getSedeCodigo() : null)
                    .carreraOrigen(rolOrigen != null ? rolOrigen.getCarreraNombre() : null)
                    .materiaCodigoBanco(banco.getMateriaCodigo())
                    .materiaNombreBanco(banco.getMateriaNombre())
                    .grupoBanco(banco.getGrupo())
                    .docenteRolActual(rol.getDocenteNombre())
                    .docenteBanco(banco.getDocenteAprobador())
                    .alertaCoincidencia(alerta)
                    .detalleError(ex.getMessage())
                    .build();
        }
    }

    private String construirAlertaCoincidencia(RolExamen rolActual, BancoPreguntas banco, RolExamen rolOrigen) {
        List<String> avisos = new ArrayList<>();
        if (rolOrigen != null && rolOrigen.getSedeCodigo() != null
                && !rolOrigen.getSedeCodigo().equalsIgnoreCase(rolActual.getSedeCodigo())) {
            avisos.add("Sede distinta (" + rolOrigen.getSedeCodigo() + " vs " + rolActual.getSedeCodigo() + ")");
        }
        String carRol = normalizarTexto(rolActual.getCarreraNombre());
        String carOrig = rolOrigen != null ? normalizarTexto(rolOrigen.getCarreraNombre()) : "";
        if (!carRol.isEmpty() && !carOrig.isEmpty() && !carRol.equals(carOrig)) {
            avisos.add("Carrera distinta (" + rolOrigen.getCarreraNombre() + " vs " + rolActual.getCarreraNombre() + ")");
        }
        String matRol = normalizarTexto(rolActual.getMateriaCodigo());
        String matBanco = normalizarTexto(banco.getMateriaCodigo());
        if (!matRol.isEmpty() && !matBanco.isEmpty() && !matRol.equals(matBanco)) {
            avisos.add("Asignatura distinta (" + banco.getMateriaCodigo() + " vs " + rolActual.getMateriaCodigo() + ")");
        }
        String grpRol = normalizarTexto(rolActual.getGrupo());
        String grpBanco = normalizarTexto(banco.getGrupo());
        if (!grpRol.isEmpty() && !grpBanco.isEmpty() && !grpRol.equals(grpBanco)) {
            avisos.add("Grupo distinto (" + banco.getGrupo() + " vs " + rolActual.getGrupo() + ")");
        }
        String docRol = normalizarTexto(rolActual.getDocenteNombre());
        String docBanco = normalizarTexto(banco.getDocenteAprobador());
        if (!docRol.isEmpty() && !docBanco.isEmpty() && !docRol.equals(docBanco)) {
            avisos.add("Docente distinto (" + banco.getDocenteAprobador() + " vs " + rolActual.getDocenteNombre() + ")");
        }
        return avisos.isEmpty() ? null : String.join(" · ", avisos);
    }

    private String normalizarTexto(String texto) {
        if (texto == null) return "";
        return java.text.Normalizer.normalize(texto.trim(), java.text.Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "")
                .replaceAll("\\s+", " ")
                .toUpperCase(Locale.ROOT);
    }

    private RolExamen buscarRolOrigenDescifrable(BancoPreguntas banco, RolExamen rolActual, BancoEncryptedPayload payload) {
        Map<String, RolExamen> candidatos = new LinkedHashMap<>();

        if (rolActual.getSeaGroupId() != null && !rolActual.getSeaGroupId().isBlank()) {
            for (RolExamen hermano : rolRepository.findBySeaGroupIdOrderByVersionDesc(rolActual.getSeaGroupId())) {
                if (!hermano.getId().equals(rolActual.getId())) {
                    candidatos.putIfAbsent(hermano.getId(), hermano);
                }
            }
        }
        if (rolActual.getMateriaCodigo() != null && rolActual.getGrupo() != null) {
            for (RolExamen hermano : rolRepository.findByMateriaCodigoAndGrupo(
                    rolActual.getMateriaCodigo(), rolActual.getGrupo())) {
                if (!hermano.getId().equals(rolActual.getId())
                        && Objects.equals(hermano.getTipoParcial(), rolActual.getTipoParcial())) {
                    candidatos.putIfAbsent(hermano.getId(), hermano);
                }
            }
        }

        for (RolExamen candidato : candidatos.values()) {
            try {
                cifradoService.descifrarTexto(payload, contextoBanco(banco.getId(), candidato.getId()));
                return candidato;
            } catch (RuntimeException ignored) {
                // Seguir probando candidatos
            }
        }
        return null;
    }

    private BancoEncryptedPayload construirPayload(BancoPreguntas banco) {
        return BancoEncryptedPayload.builder()
                .ciphertext(banco.getContenidoCifrado())
                .nonce(banco.getContenidoNonce())
                .wrappedDataKey(banco.getContenidoDekEnvuelta())
                .keyReference(banco.getContenidoKekReferencia())
                .keyVersion(banco.getContenidoKekVersion())
                .algorithm(banco.getContenidoAlgoritmo())
                .build();
    }

    private String contextoBanco(String bancoId, String rolExamenId) {
        return "banco:" + bancoId + ":rol:" + rolExamenId;
    }
}
