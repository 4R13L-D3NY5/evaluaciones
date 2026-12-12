package com.xpertiflow.evaluaciones.infrastructure.gateway;

import com.xpertiflow.evaluaciones.api.dto.gateway.*;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.util.List;

@Slf4j
@Service
public class UnitepcGatewayClient {

    private final RestClient restClient;

    @Value("${app.unitepc.client-id}")
    private String clientId;

    @Value("${app.unitepc.client-secret}")
    private String clientSecret;

    @Value("${app.unitepc.system-client-id:sea-evaluaciones}")
    private String systemClientId;

    @Value("${app.unitepc.mock-evaluations-enabled:false}")
    private boolean mockEvaluationsEnabled;

    @Value("${server.port:8080}")
    private int serverPort;

    private String accessToken;
    private Instant tokenExpiration;
    private final java.util.Map<String, java.util.Set<String>> segundaInstanciaSimuladaPorGrupo = new java.util.concurrent.ConcurrentHashMap<>();

    public void marcarSegundaInstanciaSimulada(String groupId, String studentCode) {
        if (groupId == null || groupId.isBlank() || studentCode == null || studentCode.isBlank()) {
            return;
        }
        segundaInstanciaSimuladaPorGrupo
                .computeIfAbsent(groupId.trim().toLowerCase(), k -> java.util.concurrent.ConcurrentHashMap.newKeySet())
                .add(studentCode.trim());
    }

    private List<StudentItemDto> aplicarSimulacionSegundaInstancia(String groupId, List<StudentItemDto> estudiantes) {
        if (estudiantes == null || groupId == null) {
            return estudiantes;
        }
        java.util.Set<String> simulados = segundaInstanciaSimuladaPorGrupo.get(groupId.trim().toLowerCase());
        if (simulados != null && !simulados.isEmpty()) {
            for (StudentItemDto est : estudiantes) {
                if (est.getStudentCode() != null && simulados.contains(est.getStudentCode().trim())) {
                    est.setSecondInstance(true);
                }
            }
        }
        return estudiantes;
    }

    public UnitepcGatewayClient(@Value("${app.unitepc.gateway-base-url}") String baseUrl) {
        this.restClient = RestClient.builder()
                .baseUrl(baseUrl)
                .build();
    }

    private synchronized String getToken() {
        if (accessToken != null && tokenExpiration != null && Instant.now().isBefore(tokenExpiration.minusSeconds(60))) {
            return accessToken;
        }

        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grant_type", "client_credentials");
        form.add("client_id", clientId);
        form.add("client_secret", clientSecret);

        try {
            TokenResponseDto response = restClient.post()
                    .uri("/auth/token")
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(form)
                    .retrieve()
                    .body(TokenResponseDto.class);

            if (response != null && response.getAccessToken() != null) {
                this.accessToken = response.getAccessToken();
                this.tokenExpiration = Instant.now().plusSeconds(response.getExpiresIn() != null ? response.getExpiresIn() : 300);
                log.debug("Token UNITEPC renovado, expira en {} segundos", response.getExpiresIn());
                return this.accessToken;
            }
        } catch (Exception ex) {
            if (mockEvaluationsEnabled) {
                log.warn("Fallo al obtener token real del Gateway SEA, usando mock token: {}", ex.getMessage());
                return "mock-sea-bearer-token";
            }
            throw new RuntimeException("No se pudo obtener token del gateway UNITEPC: " + ex.getMessage(), ex);
        }

        if (mockEvaluationsEnabled) {
            return "mock-sea-bearer-token";
        }
        throw new RuntimeException("No se pudo obtener token del gateway UNITEPC");
    }

    public List<BranchOfficeDto> getBranchOffices() {
        return restClient.get()
                .uri("/api/v1/university/externals/research/branchOffices")
                .headers(h -> {
                    h.setBearerAuth(getToken());
                    h.set("clientId", systemClientId);
                })
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    public List<CareerDto> getCareers(String branchOfficeCode) {
        return restClient.get()
                .uri(uriBuilder -> uriBuilder
                        .path("/api/v1/university/externals/research/careers")
                        .queryParam("branchOfficeCode", branchOfficeCode)
                        .build())
                .headers(h -> {
                    h.setBearerAuth(getToken());
                    h.set("clientId", systemClientId);
                })
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    public String resolveCareerId(String branchOfficeCode, String careerCode) {
        if (careerCode == null || careerCode.isBlank()) {
            return null;
        }
        return getCareers(branchOfficeCode).stream()
                .filter(career -> careerCode.equalsIgnoreCase(career.getCareerCode()))
                .map(CareerDto::getCareerId)
                .filter(id -> id != null && !id.isBlank())
                .findFirst()
                .orElse(null);
    }

    public List<CourseDto> getCourses(String branchOfficeCode, String careerId) {
        return restClient.get()
                .uri(uriBuilder -> uriBuilder
                        .path("/api/v1/university/externals/research/courses")
                        .queryParam("branchOfficeCode", branchOfficeCode)
                        .queryParam("careerId", careerId)
                        .build())
                .headers(h -> {
                    h.setBearerAuth(getToken());
                    h.set("clientId", systemClientId);
                })
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    public List<GroupItemDto> getGroups(String term, String branchOfficeId, String careerId, String syllabusCourseId) {
        return restClient.get()
                .uri(uriBuilder -> {
                    var builder = uriBuilder.path("/api/v1/student/externals/research/groups");
                    if (term != null && !term.isBlank()) {
                        builder.queryParam("term", term);
                    }
                    if (branchOfficeId != null && !branchOfficeId.isBlank()) {
                        builder.queryParam("branchOfficeId", branchOfficeId);
                    }
                    if (careerId != null && !careerId.isBlank()) {
                        builder.queryParam("careerId", careerId);
                    }
                    if (syllabusCourseId != null && !syllabusCourseId.isBlank()) {
                        builder.queryParam("syllabusCourseId", syllabusCourseId);
                    }
                    return builder.build();
                })
                .headers(h -> {
                    h.setBearerAuth(getToken());
                    h.set("clientId", systemClientId);
                })
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    public List<StudentItemDto> getStudentsByGroup(String groupId) {
        if (mockEvaluationsEnabled) {
            RestClient localClient = RestClient.builder().baseUrl("http://127.0.0.1:" + serverPort).build();
            return aplicarSimulacionSegundaInstancia(groupId, localClient.get()
                    .uri(uriBuilder -> uriBuilder
                            .path("/api/mock-gateway/api/v1/student/externals/research/students/byGroup")
                            .queryParam("groupId", groupId)
                            .build())
                    .headers(h -> {
                        h.setBearerAuth(getToken());
                        h.set("clientId", systemClientId);
                    })
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {}));
        }

        return aplicarSimulacionSegundaInstancia(groupId, restClient.get()
                .uri(uriBuilder -> uriBuilder
                        .path("/api/v1/student/externals/research/students/byGroup")
                        .queryParam("groupId", groupId)
                        .build())
                .headers(h -> {
                    h.setBearerAuth(getToken());
                    h.set("clientId", systemClientId);
                })
                .retrieve()
                .body(new ParameterizedTypeReference<>() {}));
    }

    public List<CampusDto> getCampuses(String branchOfficeId) {
        return restClient.get()
                .uri(uriBuilder -> {
                    var builder = uriBuilder.path("/api/v1/student/externals/research/campuses");
                    if (branchOfficeId != null && !branchOfficeId.isBlank()) {
                        builder.queryParam("branchOfficeId", branchOfficeId);
                    }
                    return builder.build();
                })
                .headers(h -> {
                    h.setBearerAuth(getToken());
                    h.set("clientId", systemClientId);
                })
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    public List<TimeFrameDto> getTimeFrames() {
        return restClient.get()
                .uri("/api/v1/university/externals/research/timeFrames")
                .headers(h -> {
                    h.setBearerAuth(getToken());
                    h.set("clientId", systemClientId);
                })
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    public TimeFrameDto getActiveTimeFrame() {
        return restClient.get()
                .uri("/api/v1/university/externals/research/timeFrames/active")
                .headers(h -> {
                    h.setBearerAuth(getToken());
                    h.set("clientId", systemClientId);
                })
                .retrieve()
                .body(TimeFrameDto.class);
    }

    public List<ResearchStudentEvaluationRegisterResponseDto> registerStudentEvaluations(ResearchStudentEvaluationRegisterInputDto input) {
        log.info("Enviando calificaciones al Gateway SEA (modo mock={}): groupId={}, syllabusCourseId={}, totalEstudiantes={}",
                mockEvaluationsEnabled, input.getGroupId(), input.getSyllabusCourseId(), input.getStudents() != null ? input.getStudents().size() : 0);
        try {
            if (mockEvaluationsEnabled) {
                RestClient localClient = RestClient.builder().baseUrl("http://127.0.0.1:" + serverPort).build();
                return localClient.post()
                        .uri("/api/mock-gateway/api/v1/student/externals/research/student-evaluations")
                        .headers(h -> {
                            h.setBearerAuth(getToken());
                            h.set("clientId", systemClientId);
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(input)
                        .retrieve()
                        .body(new ParameterizedTypeReference<List<ResearchStudentEvaluationRegisterResponseDto>>() {});
            }

            return restClient.post()
                    .uri("/api/v1/student/externals/research/student-evaluations")
                    .headers(h -> {
                        h.setBearerAuth(getToken());
                        h.set("clientId", systemClientId);
                    })
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(input)
                    .retrieve()
                    .body(new ParameterizedTypeReference<List<ResearchStudentEvaluationRegisterResponseDto>>() {});
        } catch (Exception ex) {
            log.error("Error al registrar calificaciones en el Gateway SEA: {}", ex.getMessage(), ex);
            throw new RuntimeException("Error en la comunicación con el Gateway SEA: " + ex.getMessage(), ex);
        }
    }

    public List<ResearchSecondInstanceRegisterResponseDto> registerSecondInstances(ResearchSecondInstanceRegisterInputDto input) {
        log.info("Enviando calificaciones de 2da instancia al Gateway SEA (modo mock={}): syllabusCourseId={}, totalEstudiantes={}",
                mockEvaluationsEnabled, input.getSyllabusCourseId(), input.getStudents() != null ? input.getStudents().size() : 0);
        try {
            if (mockEvaluationsEnabled) {
                RestClient localClient = RestClient.builder().baseUrl("http://127.0.0.1:" + serverPort).build();
                return localClient.post()
                        .uri("/api/mock-gateway/api/v1/student/externals/research/student-second-instances")
                        .headers(h -> {
                            h.setBearerAuth(getToken());
                            h.set("clientId", systemClientId);
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(input)
                        .retrieve()
                        .body(new ParameterizedTypeReference<List<ResearchSecondInstanceRegisterResponseDto>>() {});
            }

            return restClient.post()
                    .uri("/api/v1/student/externals/research/student-second-instances")
                    .headers(h -> {
                        h.setBearerAuth(getToken());
                        h.set("clientId", systemClientId);
                    })
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(input)
                    .retrieve()
                    .body(new ParameterizedTypeReference<List<ResearchSecondInstanceRegisterResponseDto>>() {});
        } catch (Exception ex) {
            log.error("Error al registrar calificaciones de 2da instancia en el Gateway SEA: {}", ex.getMessage(), ex);
            throw new RuntimeException("Error en la comunicación con el Gateway SEA: " + ex.getMessage(), ex);
        }
    }

    public void clearToken() {
        this.accessToken = null;
        this.tokenExpiration = null;
    }
}
