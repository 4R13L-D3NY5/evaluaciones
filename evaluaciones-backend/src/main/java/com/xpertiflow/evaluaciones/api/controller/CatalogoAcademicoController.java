package com.xpertiflow.evaluaciones.api.controller;

import com.xpertiflow.evaluaciones.api.dto.gateway.*;
import com.xpertiflow.evaluaciones.application.AccesoAcademicoService;
import com.xpertiflow.evaluaciones.application.CampusCarrerasService;
import com.xpertiflow.evaluaciones.infrastructure.gateway.UnitepcGatewayClient;
import com.xpertiflow.evaluaciones.infrastructure.security.ClientIpUtil;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@RestController
@RequestMapping("/api/catalogo-academico")
@RequiredArgsConstructor
@Tag(name = "Catálogo Académico", description = "Proxy al gateway institucional UNITEPC")
public class CatalogoAcademicoController {

    private final UnitepcGatewayClient unitepcGatewayClient;
    private final AccesoAcademicoService accesoAcademicoService;
    private final CampusCarrerasService campusCarrerasService;

    @Value("${app.unitepc.gateway-base-url:}")
    private String gatewayBaseUrl;

    @Value("${app.unitepc.mock-evaluations-enabled:false}")
    private boolean mockEvaluationsEnabled;

    private final Map<String, Set<String>> segundaInstanciaSimuladaPorGrupo = new ConcurrentHashMap<>();

    @GetMapping("/sedes")
    @Operation(summary = "Listar sedes UNITEPC")
    public ResponseEntity<List<BranchOfficeDto>> sedes(Authentication authentication) {
        return ResponseEntity.ok(accesoAcademicoService.filtrarSedesParaUsuario(
                unitepcGatewayClient.getBranchOffices(), authentication));
    }

    @GetMapping("/carreras")
    @Operation(summary = "Listar carreras por sede")
    public ResponseEntity<List<CareerDto>> carreras(@RequestParam String branchOfficeCode,
                                                    Authentication authentication) {
        return ResponseEntity.ok(accesoAcademicoService.filtrarCarrerasParaUsuario(
                unitepcGatewayClient.getCareers(branchOfficeCode), branchOfficeCode, authentication));
    }

    @GetMapping("/asignaturas")
    @Operation(summary = "Listar asignaturas por sede y carrera")
    public ResponseEntity<List<CourseDto>> asignaturas(
            @RequestParam String branchOfficeCode,
            @RequestParam String careerId,
            Authentication authentication) {
        // El servicio institucional de SEA recibe el UUID de la carrera. El
        // código solo se resuelve internamente para aplicar las restricciones
        // de alcance del usuario, que históricamente se guardan por código.
        CareerDto carrera = unitepcGatewayClient.getCareers(branchOfficeCode).stream()
                .filter(item -> careerId.equals(item.getCareerId()))
                .findFirst()
                .orElse(null);
        if (carrera == null || !accesoAcademicoService.puedeConsultarCarrera(
                branchOfficeCode, carrera.getCareerCode(), authentication)) {
            return ResponseEntity.ok(List.of());
        }
        return ResponseEntity.ok(accesoAcademicoService.filtrarAsignaturasParaUsuario(
                unitepcGatewayClient.getCourses(branchOfficeCode, careerId),
                branchOfficeCode,
                carrera.getCareerCode(),
                authentication));
    }

    @GetMapping("/grupos")
    @Operation(summary = "Listar grupos por gestión, sede, carrera y asignatura")
    public ResponseEntity<List<GroupItemDto>> grupos(
            @RequestParam(required = false, defaultValue = "2-2026") String term,
            @RequestParam(required = false) String branchOfficeId,
            @RequestParam(required = false) String careerId,
            @RequestParam(required = false) String syllabusCourseId,
            @RequestParam(required = false) String branchOfficeCode,
            @RequestParam(required = false) String careerCode,
            Authentication authentication) {
        if (branchOfficeCode != null && !branchOfficeCode.isBlank()
                && !accesoAcademicoService.puedeConsultarSede(branchOfficeCode, authentication)) {
            return ResponseEntity.ok(List.of());
        }
        if (careerCode != null && !careerCode.isBlank()
                && !accesoAcademicoService.puedeConsultarCarrera(branchOfficeCode, careerCode, authentication)) {
            return ResponseEntity.ok(List.of());
        }
        return ResponseEntity.ok(accesoAcademicoService.filtrarGruposParaUsuario(
                unitepcGatewayClient.getGroups(term, branchOfficeId, careerId, syllabusCourseId), authentication));
    }

    @GetMapping("/estudiantes")
    @Operation(summary = "Listar estudiantes por grupo")
    public ResponseEntity<List<StudentItemDto>> estudiantes(@RequestParam String groupId) {
        return ResponseEntity.ok(unitepcGatewayClient.getStudentsByGroup(groupId));
    }

    @PostMapping("/simular-habilitacion-segunda-instancia")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Simular habilitación de pago de 2da instancia en entorno local/dev")
    public ResponseEntity<Map<String, Object>> simularHabilitacionSegundaInstancia(
            @RequestParam String groupId,
            @RequestParam String studentCode) {
        boolean esEntornoLocalODev = mockEvaluationsEnabled
                || (gatewayBaseUrl != null && (gatewayBaseUrl.contains("gw-dev")
                || gatewayBaseUrl.contains("localhost")
                || gatewayBaseUrl.contains("127.0.0.1")));
        if (!esEntornoLocalODev) {
            throw new IllegalStateException("La simulación de 2da instancia solo está permitida en entorno local/dev.");
        }
        unitepcGatewayClient.marcarSegundaInstanciaSimulada(groupId, studentCode);
        return ResponseEntity.ok(Map.of(
                "groupId", groupId,
                "studentCode", studentCode.trim(),
                "secondInstance", true
        ));
    }

    @GetMapping("/campus")
    @Operation(summary = "Listar campus físicos")
    public ResponseEntity<List<CampusDto>> campus(@RequestParam(required = false) String branchOfficeId,
                                                  Authentication authentication) {
        // El personal debe solicitar el campus dentro de una sede ya autorizada;
        // no se expone un catálogo global para evitar ampliar su alcance.
        if (authentication != null
                && authentication.getAuthorities().stream()
                .anyMatch(authority -> authority.getAuthority().equals("ROLE_PERSONAL_EVALUACIONES"))
                && (branchOfficeId == null || branchOfficeId.isBlank())) {
            return ResponseEntity.ok(List.of());
        }

        if (branchOfficeId != null && !branchOfficeId.isBlank()
                && !puedeConsultarSedePorId(branchOfficeId, authentication)) {
            return ResponseEntity.ok(List.of());
        }
        String sedeCodigo = null;
        try {
            sedeCodigo = unitepcGatewayClient.getBranchOffices().stream()
                    .filter(sede -> branchOfficeId != null && branchOfficeId.equalsIgnoreCase(sede.getBranchOfficeId()))
                    .map(BranchOfficeDto::getCode)
                    .findFirst()
                    .orElse(null);
        } catch (Exception ex) {
            log.warn("No se pudo resolver sedeCodigo desde branchOffices para {}: {}", branchOfficeId, ex.getMessage());
        }

        List<CampusDto> campuses = List.of();
        try {
            List<CampusDto> remotos = unitepcGatewayClient.getCampuses(branchOfficeId);
            if (remotos != null) {
                campuses = accesoAcademicoService.filtrarCampusParaUsuario(remotos, sedeCodigo, authentication);
            }
        } catch (Exception ex) {
            log.warn("Fallo al consultar campus en Gateway SEA (branchOfficeId={}), aplicando fallback local: {}",
                    branchOfficeId, ex.getMessage());
        }

        if (campuses.isEmpty() && sedeCodigo != null) {
            campuses = accesoAcademicoService.obtenerCampusAsignadosFallback(sedeCodigo, branchOfficeId, authentication);
        }
        return ResponseEntity.ok(campuses);
    }

    @GetMapping("/campus-carreras")
    @Operation(summary = "Listar carreras asignadas a un campus")
    public ResponseEntity<List<CampusCarreraItemDto>> campusCarreras(
            @RequestParam String sedeCodigo,
            @RequestParam(required = false) String campusId,
            @RequestParam(required = false) String campusCodigo,
            @RequestParam String campusNombre,
            Authentication authentication) {
        CampusCarrerasRequestDto request = new CampusCarrerasRequestDto();
        request.setSedeCodigo(sedeCodigo);
        request.setCampusId(campusId);
        request.setCampusCodigo(campusCodigo);
        request.setCampusNombre(campusNombre);
        return ResponseEntity.ok(campusCarrerasService.listar(request, authentication));
    }

    @PutMapping("/campus-carreras")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Guardar carreras asignadas a un campus")
    public ResponseEntity<List<CampusCarreraItemDto>> guardarCampusCarreras(
            @Valid @RequestBody CampusCarrerasRequestDto request,
            Authentication authentication,
            HttpServletRequest httpRequest) {
        String actor = authentication != null ? authentication.getName() : "SISTEMA";
        String ipOrigen = ClientIpUtil.obtenerIpCliente(httpRequest);
        return ResponseEntity.ok(campusCarrerasService.guardar(request, authentication, actor, ipOrigen));
    }

    private boolean puedeConsultarSedePorId(String branchOfficeId, Authentication authentication) {
        return unitepcGatewayClient.getBranchOffices().stream()
                .filter(sede -> branchOfficeId.equalsIgnoreCase(sede.getBranchOfficeId()))
                .findFirst()
                .map(sede -> accesoAcademicoService.puedeConsultarSede(sede.getCode(), authentication))
                .orElse(false);
    }

    @GetMapping("/gestiones")
    @Operation(summary = "Listar gestiones institucionales")
    public ResponseEntity<List<TimeFrameDto>> gestiones() {
        return ResponseEntity.ok(unitepcGatewayClient.getTimeFrames());
    }

    @GetMapping("/gestiones/activa")
    @Operation(summary = "Obtener gestión activa")
    public ResponseEntity<TimeFrameDto> gestionActiva() {
        return ResponseEntity.ok(unitepcGatewayClient.getActiveTimeFrame());
    }
}
