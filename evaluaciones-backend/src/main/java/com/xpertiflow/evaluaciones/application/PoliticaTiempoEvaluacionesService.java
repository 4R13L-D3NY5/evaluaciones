package com.xpertiflow.evaluaciones.application;

import com.xpertiflow.evaluaciones.api.dto.ConfiguracionEvaluacionesDto;
import com.xpertiflow.evaluaciones.domain.entity.AuditoriaEvaluacion;
import com.xpertiflow.evaluaciones.domain.entity.RolExamen;
import com.xpertiflow.evaluaciones.domain.repository.AuditoriaEvaluacionRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Política única para las ventanas operativas de Lista de Evaluaciones.
 *
 * El rol Personal de Evaluaciones se controla con la hora del servidor. La
 * interfaz puede anticipar el bloqueo, pero nunca puede sustituir estas
 * validaciones.
 */
@Service
@RequiredArgsConstructor
public class PoliticaTiempoEvaluacionesService {

    private static final Pattern HORA = Pattern.compile("(\\d{1,2}):(\\d{2})");
    private static final DateTimeFormatter HORA_CORTA = DateTimeFormatter.ofPattern("H:mm", Locale.ROOT);

    private final ConfiguracionEvaluacionesService configuracionService;
    private final AuditoriaEvaluacionRepository auditoriaRepository;

    public boolean esPersonal(Authentication authentication) {
        return authentication != null
                && authentication.getAuthorities().stream()
                .anyMatch(authority -> "ROLE_PERSONAL_EVALUACIONES".equals(authority.getAuthority()));
    }

    /**
     * Oculta al personal los roles cuya publicación operativa todavía no se
     * encuentra dentro de la anticipación configurada.
     */
    public List<RolExamen> filtrarListaParaPersonal(List<RolExamen> roles,
                                                     Authentication authentication) {
        if (!esPersonal(authentication)) return roles;
        LocalDateTime ahora = LocalDateTime.now();
        int horasAntes = configuracion().getHorasAntesLista();
        return roles.stream()
                .filter(rol -> inicioExamenSeguro(rol)
                        .map(inicio -> !ahora.isBefore(inicio.minusHours(horasAntes)))
                        .orElse(false))
                .toList();
    }

    public void exigirGeneracionHabilitada(RolExamen rol, Authentication authentication) {
        if (!esPersonal(authentication)) return;
        LocalDateTime inicio = inicioExamenObligatorio(rol);
        int horasAntes = configuracion().getHorasAntesGeneracion();
        LocalDateTime habilitadoDesde = inicio.minusHours(horasAntes);
        if (LocalDateTime.now().isBefore(habilitadoDesde)) {
            throw new VentanaTemporalException("La generación todavía no está habilitada para el personal de evaluaciones. "
                    + "Se habilita desde " + formatear(habilitadoDesde) + " (" + horasAntes + " h antes del examen).");
        }
    }

    public void exigirEntregaHabilitada(RolExamen rol, Authentication authentication) {
        if (!esPersonal(authentication)) return;
        LocalDateTime inicio = inicioExamenObligatorio(rol);
        int minutosAntes = configuracion().getMinutosAntesEntrega();
        LocalDateTime habilitadoDesde = inicio.minusMinutes(minutosAntes);
        if (LocalDateTime.now().isBefore(habilitadoDesde)) {
            throw new VentanaTemporalException("La entrega todavía no está habilitada para el personal de evaluaciones. "
                    + "Se habilita desde " + formatear(habilitadoDesde) + " (" + minutosAntes + " min antes del examen).");
        }
    }

    public void exigirPatronHabilitado(RolExamen rol, Authentication authentication) {
        if (!esPersonal(authentication)) return;
        LocalDateTime inicio = inicioExamenObligatorio(rol);
        int horasPostPatron = configuracion().getHorasPostPatron();
        LocalDateTime habilitadoDesde = inicio.plusHours(horasPostPatron);
        if (LocalDateTime.now().isBefore(habilitadoDesde)) {
            throw new VentanaTemporalException("El patrón oficial todavía está protegido para el personal de evaluaciones. "
                    + "Estará disponible desde " + formatear(habilitadoDesde) + " (" + horasPostPatron + " h después del examen).");
        }
    }

    public boolean esPatronLiberado(RolExamen rol) {
        if (rol == null) return false;
        return inicioExamenSeguro(rol)
                .map(inicio -> !LocalDateTime.now().isBefore(inicio.plusHours(configuracion().getHorasPostPatron())))
                .orElse(true);
    }

    public int getHorasPostPatron() {
        return configuracion().getHorasPostPatron();
    }

    public boolean estaHabilitadaGeneracion(RolExamen rol, Authentication authentication) {
        if (!esPersonal(authentication)) return true;
        return inicioExamenSeguro(rol)
                .map(inicio -> !LocalDateTime.now().isBefore(
                        inicio.minusHours(configuracion().getHorasAntesGeneracion())))
                .orElse(false);
    }

    public boolean estaHabilitadaEntrega(RolExamen rol, Authentication authentication) {
        if (!esPersonal(authentication)) return true;
        return inicioExamenSeguro(rol)
                .map(inicio -> !LocalDateTime.now().isBefore(
                        inicio.minusMinutes(configuracion().getMinutosAntesEntrega())))
                .orElse(false);
    }

    public void exigirDevolucionHabilitada(RolExamen rol, Authentication authentication) {
        if (esAdministrador(authentication)) return;
        LocalDateTime inicio = inicioExamenObligatorio(rol);
        int minutosMinimos = configuracion().getMinutosMinimosDevolucion();

        LocalDateTime momentoBase = calcularMomentoInicioEfectivo(rol, inicio);
        LocalDateTime habilitadoDesde = momentoBase.plusMinutes(minutosMinimos);
        if (LocalDateTime.now().isBefore(habilitadoDesde)) {
            throw new VentanaTemporalException("La devolución todavía no está habilitada. "
                    + "Se habilita desde " + formatear(habilitadoDesde) + " (" + minutosMinimos + " min mínimos de desarrollo del examen).");
        }
    }

    public boolean estaHabilitadaDevolucion(RolExamen rol, Authentication authentication) {
        if (esAdministrador(authentication)) return true;
        return inicioExamenSeguro(rol).map(inicio -> {
            int minutosMinimos = configuracion().getMinutosMinimosDevolucion();
            LocalDateTime momentoBase = calcularMomentoInicioEfectivo(rol, inicio);
            return !LocalDateTime.now().isBefore(momentoBase.plusMinutes(minutosMinimos));
        }).orElse(false);
    }

    private LocalDateTime calcularMomentoInicioEfectivo(RolExamen rol, LocalDateTime inicio) {
        if (auditoriaRepository != null && rol != null && rol.getId() != null) {
            Optional<AuditoriaEvaluacion> auditEntrega = auditoriaRepository
                    .findFirstByRolExamenIdAndEtapaDestinoOrderByFechaEventoDesc(rol.getId(), "ENTREGADO");
            if (auditEntrega.isPresent() && auditEntrega.get().getFechaEvento() != null) {
                LocalDateTime fechaEntrega = auditEntrega.get().getFechaEvento();
                if (fechaEntrega.isAfter(inicio)) {
                    return fechaEntrega;
                }
            }
        }
        return inicio;
    }

    public boolean esAdministrador(Authentication authentication) {
        return authentication != null
                && authentication.getAuthorities().stream()
                .anyMatch(authority -> "ROLE_ADMINISTRADOR_SISTEMA".equals(authority.getAuthority()));
    }

    public boolean esVicerrector(Authentication authentication) {
        return authentication != null
                && authentication.getAuthorities().stream()
                .anyMatch(authority -> "ROLE_VICERRECTOR".equals(authority.getAuthority()));
    }

    public boolean esDirectorCarrera(Authentication authentication) {
        return authentication != null
                && authentication.getAuthorities().stream()
                .anyMatch(authority -> "ROLE_DIRECTOR_CARRERA".equals(authority.getAuthority()));
    }

    public boolean esAutoridadAcademica(Authentication authentication) {
        return esVicerrector(authentication) || esDirectorCarrera(authentication);
    }

    public void exigirCreacionPermitida(Authentication authentication) {
        exigirCreacionPermitida(null, authentication);
    }

    public void exigirCreacionPermitida(com.xpertiflow.evaluaciones.api.dto.RolExamenRequestDto dto, Authentication authentication) {
        if (esDirectorCarrera(authentication)) {
            boolean esSegundaInstancia = dto != null
                    && dto.getTipoParcial() == com.xpertiflow.evaluaciones.domain.enums.TipoParcial.SEGUNDA_INSTANCIA;
            Boolean permitirDirector = esSegundaInstancia
                    ? configuracion().getPermitirDirectorSegundaInstancia()
                    : configuracion().getPermitirDirectorEdicionRoles();
            if (permitirDirector != null && !permitirDirector) {
                throw new org.springframework.security.access.AccessDeniedException(
                        esSegundaInstancia
                                ? "El Director de Carrera tiene deshabilitada la programación de 2da Instancia por configuración institucional."
                                : "El Director de Carrera tiene deshabilitado el registro manual de exámenes por configuración institucional.");
            }
        }
    }

    public void exigirEdicionPermitida(RolExamen rol, java.time.LocalDate nuevaFecha, Authentication authentication) {
        exigirEdicionPermitida(rol, nuevaFecha, null, authentication);
    }

    public void exigirEdicionPermitida(RolExamen rol, java.time.LocalDate nuevaFecha, String nuevoHorario, Authentication authentication) {
        if (esDirectorCarrera(authentication)) {
            boolean esSegundaInstancia = rol != null
                    && rol.getTipoParcial() == com.xpertiflow.evaluaciones.domain.enums.TipoParcial.SEGUNDA_INSTANCIA;
            Boolean permitirDirector = esSegundaInstancia
                    ? configuracion().getPermitirDirectorSegundaInstancia()
                    : configuracion().getPermitirDirectorEdicionRoles();
            if (permitirDirector != null && !permitirDirector) {
                throw new org.springframework.security.access.AccessDeniedException(
                        esSegundaInstancia
                                ? "El Director de Carrera tiene deshabilitada la edición de 2da Instancia por configuración institucional."
                                : "El Director de Carrera tiene deshabilitada la edición de roles de examen por configuración institucional.");
            }
        }
        if (esAdministrador(authentication) || esAutoridadAcademica(authentication)) {
            return;
        }

        int horasCandado = configuracion().getHorasCandado72() != null
                ? configuracion().getHorasCandado72()
                : 72;

        inicioExamenSeguro(rol).ifPresent(inicio -> {
            LocalDateTime limiteCandado = inicio.minusHours(horasCandado);
            if (LocalDateTime.now().isAfter(limiteCandado)) {
                throw new RuntimeException("No es posible editar el examen: se encuentra dentro del candado de seguridad ("
                        + horasCandado + " horas previas al inicio de la prueba).");
            }
        });

        if (nuevaFecha != null) {
            exigirFechaHoraPermitidaPorCandado(nuevaFecha, nuevoHorario != null ? nuevoHorario : rol.getHorario(), authentication);
        }
    }

    public void exigirFechaHoraPermitidaPorCandado(java.time.LocalDate fecha, String horario, Authentication authentication) {
        if (esAdministrador(authentication) || esAutoridadAcademica(authentication)) {
            return;
        }

        if (fecha == null) {
            throw new RuntimeException("La fecha del examen es obligatoria.");
        }

        int horasCandado = configuracion().getHorasCandado72() != null
                ? configuracion().getHorasCandado72()
                : 72;

        int horaInicio = 8;
        int minutoInicio = 0;
        if (horario != null) {
            Matcher matcher = HORA.matcher(horario);
            if (matcher.find()) {
                horaInicio = Integer.parseInt(matcher.group(1));
                minutoInicio = Integer.parseInt(matcher.group(2));
            }
        }

        LocalDateTime inicioExamen = fecha.atTime(horaInicio, minutoInicio);
        LocalDateTime limiteMinimo = LocalDateTime.now().plusHours(horasCandado);

        if (inicioExamen.isBefore(limiteMinimo)) {
            throw new RuntimeException("No es posible programar el examen: la fecha y hora seleccionada se encuentra dentro del candado de seguridad de "
                    + horasCandado + " horas previas.");
        }
    }

    public void exigirEliminacionPermitida(RolExamen rol, Authentication authentication) {
        if (esDirectorCarrera(authentication)) {
            Boolean permitirDirector = configuracion().getPermitirDirectorEdicionRoles();
            if (permitirDirector != null && !permitirDirector) {
                throw new org.springframework.security.access.AccessDeniedException(
                        "El Director de Carrera tiene deshabilitada la eliminación de roles de examen por configuración institucional.");
            }
        }
        if (esAdministrador(authentication) || esAutoridadAcademica(authentication)) {
            return;
        }

        int horasCandado = configuracion().getHorasCandado72() != null
                ? configuracion().getHorasCandado72()
                : 72;

        inicioExamenSeguro(rol).ifPresent(inicio -> {
            LocalDateTime limiteCandado = inicio.minusHours(horasCandado);
            if (LocalDateTime.now().isAfter(limiteCandado)) {
                throw new RuntimeException("No es posible eliminar el examen: se encuentra dentro del candado de seguridad ("
                        + horasCandado + " horas previas al inicio de la prueba).");
            }
        });
    }

    private ConfiguracionEvaluacionesDto configuracion() {
        ConfiguracionEvaluacionesDto configuracion = configuracionService.obtener();
        if (configuracion.getHorasAntesLista() == null) configuracion.setHorasAntesLista(24);
        if (configuracion.getHorasAntesGeneracion() == null) configuracion.setHorasAntesGeneracion(144);
        if (configuracion.getMinutosAntesEntrega() == null) configuracion.setMinutosAntesEntrega(15);
        if (configuracion.getHorasPostPatron() == null) configuracion.setHorasPostPatron(8);
        if (configuracion.getHorasCandado72() == null) configuracion.setHorasCandado72(72);
        if (configuracion.getMinutosMinimosDevolucion() == null) configuracion.setMinutosMinimosDevolucion(45);
        return configuracion;
    }

    private LocalDateTime inicioExamenObligatorio(RolExamen rol) {
        return inicioExamenSeguro(rol).orElseThrow(() -> new VentanaTemporalException(
                "El examen no tiene una fecha y hora oficial válidas; no se puede aplicar la ventana cronológica."));
    }

    private java.util.Optional<LocalDateTime> inicioExamenSeguro(RolExamen rol) {
        if (rol == null || rol.getFecha() == null || rol.getHorario() == null) {
            return java.util.Optional.empty();
        }
        Matcher matcher = HORA.matcher(rol.getHorario());
        if (!matcher.find()) return java.util.Optional.empty();
        try {
            int hora = Integer.parseInt(matcher.group(1));
            int minuto = Integer.parseInt(matcher.group(2));
            if (hora > 23 || minuto > 59) return java.util.Optional.empty();
            return java.util.Optional.of(LocalDateTime.of(rol.getFecha(), LocalTime.of(hora, minuto)));
        } catch (NumberFormatException | DateTimeParseException exception) {
            return java.util.Optional.empty();
        }
    }

    private String formatear(LocalDateTime fecha) {
        return fecha.format(DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm", Locale.ROOT));
    }
}
