# Deep 12 — Formulas, units, constants, and validation values

The single source of truth for every number Physia computes, displays, or claims. If code and
this document disagree, one of them is a bug — file it, don't silently pick. Constants live in
one typed module (`src/physics/constants.ts`) generated-checked against §2; formulas live next
to their solvers with a comment citing the section here. Experiment IDs refer to
`docs/deep/11-experiment-catalog.md`.

## 1. Units policy

- **SI internally, always.** Scene IR, solvers, saved files, CSV export: metres, kilograms,
  seconds, amperes, kelvin, moles, candela; derived SI (N, J, W, Pa, Hz, C, V, Ω, F, H, T, Wb).
- **Display conversion is view-only.** km, cm, mm, g, min, h, day, year, °C, eV, AU, ly,
  km/h may appear in readouts; converting display never mutates state (tested).
- Angles: radians internally; degrees in beginner UI; grads never. Angular velocity rad/s,
  frequency Hz, and the UI must never label ω as "Hz" (a classic bug — lint for it).
- Temperature: kelvin internally; °C display = K − 273.15 exactly. Below 0 K is refused in UI.
- Astronomy scenes (GRV) may *display* AU/year/solar masses, but state stays SI; scale/time
  compression factors are explicit scene fields shown on screen (doc 11), never hidden constants.
- Quantum scenes may display eV and nm; state stays SI (joules, metres) with ħ in J·s.
- Every numeric input field shows its unit; every graph axis shows quantity + unit; CSV header
  row is `t_s, x_m, v_m_per_s, …` (ASCII, machine-readable, locale-independent).

### SI prefixes (display formatting)

| Prefix | Symbol | Factor | | Prefix | Symbol | Factor |
|---|---|---|---|---|---|---|
| quetta | Q | 10³⁰ | | deci | d | 10⁻¹ |
| ronna | R | 10²⁷ | | centi | c | 10⁻² |
| yotta | Y | 10²⁴ | | milli | m | 10⁻³ |
| zetta | Z | 10²¹ | | micro | µ | 10⁻⁶ |
| exa | E | 10¹⁸ | | nano | n | 10⁻⁹ |
| peta | P | 10¹⁵ | | pico | p | 10⁻¹² |
| tera | T | 10¹² | | femto | f | 10⁻¹⁵ |
| giga | G | 10⁹ | | atto | a | 10⁻¹⁸ |
| mega | M | 10⁶ | | zepto | z | 10⁻²¹ |
| kilo | k | 10³ | | yocto | y | 10⁻²⁴ |
| hecto | h | 10² | | | | |
| deca | da | 10¹ | | | | |

Formatting rules: 3 significant figures by default in readouts (Advanced: up to 6); choose the
prefix so the mantissa is in [1, 1000); never stack prefixes; a space between number and unit
(`9.81 m/s²`), except % and °. fa locale: Persian digits optional, decimal separator ٫ when
Persian digits are on, unit symbols stay Latin, numbers inside formulas stay LTR-isolated.

### Conversions used (exact where defined)

| Quantity | Conversion |
|---|---|
| 1 AU | 149 597 870 700 m (exact) |
| 1 ly | c × Julian year = 9.4607304725808×10¹⁵ m |
| 1 pc | 648000/π AU ≈ 3.08567758149137×10¹⁶ m |
| 1 eV | 1.602176634×10⁻¹⁹ J (exact) |
| 1 cal (thermochemical) | 4.184 J (exact); food Calorie = 1 kcal — UI must disambiguate |
| 1 atm | 101 325 Pa (exact); 1 bar = 10⁵ Pa; 1 mmHg ≈ 133.322 Pa |
| 1 hp (mechanical) | 745.699872 W |
| 1 rpm | 2π/60 rad/s |
| °C → K | +273.15 (exact); °F shown only if user enables imperial display |
| 1 M☉ | 1.98847×10³⁰ kg; 1 M⊕ = 5.9722×10²⁴ kg; R⊕ = 6.371×10⁶ m (mean) |

## 2. Physical constants (CODATA 2018 / SI exact)

Exact by SI definition: c, h, e, k_B, N_A. Others: CODATA 2018 recommended values. The code
module stores full precision; display rounds. A CI test asserts these literals so a typo'd
constant fails the build.

| Symbol | Name | Value | Unit |
|---|---|---|---|
| c | speed of light in vacuum | 299 792 458 | m/s (exact) |
| h | Planck constant | 6.62607015×10⁻³⁴ | J·s (exact) |
| ħ | reduced Planck h/2π | 1.054571817×10⁻³⁴ | J·s |
| e | elementary charge | 1.602176634×10⁻¹⁹ | C (exact) |
| k_B | Boltzmann constant | 1.380649×10⁻²³ | J/K (exact) |
| N_A | Avogadro constant | 6.02214076×10²³ | mol⁻¹ (exact) |
| R | molar gas constant N_A·k_B | 8.314462618 | J/(mol·K) |
| G | gravitational constant | 6.67430×10⁻¹¹ | m³/(kg·s²) |
| g₀ | standard gravity | 9.80665 | m/s² (exact by definition; default scene g = 9.81) |
| ε₀ | vacuum permittivity | 8.8541878128×10⁻¹² | F/m |
| μ₀ | vacuum permeability | 1.25663706212×10⁻⁶ | H/m |
| k_e | Coulomb constant 1/4πε₀ | 8.9875517923×10⁹ | N·m²/C² |
| m_e | electron mass | 9.1093837015×10⁻³¹ | kg |
| m_p | proton mass | 1.67262192369×10⁻²⁷ | kg |
| m_n | neutron mass | 1.67492749804×10⁻²⁷ | kg |
| u | atomic mass unit | 1.66053906660×10⁻²⁷ | kg |
| σ | Stefan–Boltzmann | 5.670374419×10⁻⁸ | W/(m²·K⁴) |
| b | Wien displacement | 2.897771955×10⁻³ | m·K |
| R_∞ | Rydberg constant | 10 973 731.568160 | m⁻¹ |
| a₀ | Bohr radius | 5.29177210903×10⁻¹¹ | m |
| E_h | Hartree energy | 4.3597447222071×10⁻¹⁸ | J = 27.211386245988 eV |
| μ_B | Bohr magneton | 9.2740100783×10⁻²⁴ | J/T |
| Φ₀ | magnetic flux quantum h/2e | 2.067833848×10⁻¹⁵ | Wb |
| Z₀ | impedance of free space | 376.730313668 | Ω |

Material/planetary presets (editable, labeled approximate): water ρ=1000 kg/m³ (4 °C),
ice 917, steel 7850, aluminium 2700, wood (pine) 500, honey 1420, glycerin 1260, air at
20 °C/1 atm 1.204 kg/m³, speed of sound in air 343 m/s (20 °C; formula §6), in water
1480 m/s. Surface gravity: Moon 1.62, Mars 3.71, Venus 8.87, Jupiter 24.79 m/s².
Friction presets (μs/μk, typical textbook): steel–steel 0.74/0.57, wood–wood 0.5/0.3,
rubber–asphalt 1.0/0.8, ice–ice 0.1/0.03, Teflon–steel 0.04/0.04 — UI calls them "typical",
never exact, and users can edit.

## 3. Mechanics formulas

Kinematics (constant a): v=v₀+at; x=x₀+v₀t+½at²; v²=v₀²+2aΔx. Vector forms in code; scalar
forms in beginner cards. Projectile (no drag): x=v₀cosθ·t, y=v₀sinθ·t−½gt²,
range R=v₀²sin2θ/g, apex H=(v₀sinθ)²/2g, flight time T=2v₀sinθ/g (level ground).
With quadratic drag: F_d=−½ρC_dA|v|v; terminal velocity v_t=√(2mg/ρC_dA); no closed-form
range — numeric, and the card says so (MEC-04).

Dynamics: ΣF=ma; weight W=mg; friction f_s≤μsN, f_k=μkN opposing slip; normal on incline
N=mgcosθ, slip condition tanθ>μs. Momentum p=mv; impulse J=∫F dt=Δp. Elastic collision 1D:
v₁′=((m₁−m₂)v₁+2m₂v₂)/(m₁+m₂), v₂′=((m₂−m₁)v₂+2m₁v₁)/(m₁+m₂). Restitution e: relative speed
after = e × before. Perfectly inelastic: v′=(m₁v₁+m₂v₂)/(m₁+m₂),
ΔKE=−½·(m₁m₂/(m₁+m₂))·(v₁−v₂)².

Energy: KE=½mv²; PE_grav=mgy (near surface), −GMm/r (general); spring PE=½kx²;
work W=∫F·dx; power P=F·v. Work–energy theorem is a live readout identity in MEC scenes.

Rotation: τ=r×F, |τ|=rFsinφ; I=Σmr²; τ_net=Iα (fixed axis); L=Iω (principal axis);
KE_rot=½Iω². Moments of inertia used: solid sphere ⅖mr², hollow sphere ⅔mr², solid cylinder
½mr², hoop mr², rod about center (1/12)mL², rod about end ⅓mL², disk ½mr², rectangular plate
(1/12)m(a²+b²). Rolling without slipping: a=g·sinθ/(1+I/mr²), constraint v=ωr, static friction
does no work (stated in MEC-18 card — it surprises everyone).

Oscillations: spring ω=√(k/m), T=2π√(m/k); pendulum small-angle T=2π√(L/g), large-angle
correction T≈T₀(1+θ₀²/16+11θ₀⁴/3072) (θ₀ in radians; Advanced shows it, MEC-10);
physical pendulum T=2π√(I/mgd). Damped: x=Ae^(−ζω₀t)cos(ω_d t), ω_d=ω₀√(1−ζ²),
critical damping c_c=2√(km). Driven resonance peak near ω₀, quality Q=ω₀m/c (MEC-13).
Circular motion: a_c=v²/r=ω²r toward center; banked curve tanθ=v²/(rg) (MEC-14).
Atwood: a=(m₁−m₂)g/(m₁+m₂+I_pulley/r²), tension differs per side if pulley has inertia —
Advanced shows both tensions; beginner formula assumes massless pulley and says so.

## 4. Gravity and orbits

Newton: F=Gm₁m₂/r², potential U=−Gm₁m₂/r, field g=GM/r². Circular orbit v=√(GM/r),
period T=2π√(r³/GM). Escape v_esc=√(2GM/r). Vis-viva: v²=GM(2/r−1/a). Kepler III:
T²=4π²a³/(G(M+m)). Specific orbital energy ε=v²/2−GM/r=−GM/2a; specific angular momentum
h=|r×v|; eccentricity from e=√(1+2εh²/(GM)²). Kepler equation M=E−e·sinE solved by
Newton iteration (convergence guard e<0.95; above that, bisection fallback — tested).
Barycenter r₁=a·m₂/(m₁+m₂). Hill radius r_H≈a(m/3M)^⅓. Roche limit (fluid satellite)
d≈2.44R(ρ_primary/ρ_satellite)^⅓. Tidal acceleration across body size Δr: ≈2GMΔr/r³.
Slingshot (planet frame): |v∞| preserved, direction rotates; heliocentric Δv ≤ 2v_planet.
Schwarzschild radius R_s=2GM/c²; ISCO=3R_s (non-rotating); photon sphere 1.5R_s.
Einstein ring θ_E=√(4GM/c² · d_ls/(d_l·d_s)) (GRV-14, Visual model).
N-body softening: force uses (r²+ε²)^−3/2 with ε per scene (default 10⁻³ of scene scale);
ε is displayed in Advanced and energy drift is plotted — hiding either is a bug.

## 5. Fluids

Hydrostatics: p=p₀+ρgh; buoyant force F_b=ρ_fluid·V_sub·g; floating fraction submerged
=ρ_obj/ρ_fluid. Pascal: Δp transmitted undiminished, F₂/F₁=A₂/A₁.
Continuity (incompressible): A₁v₁=A₂v₂. Bernoulli (steady, incompressible, inviscid, along
streamline — all four conditions printed on FLU-06 card): p+½ρv²+ρgy=const.
Torricelli: v=√(2gh). Reynolds Re=ρvL/η; pipe transition ≈2300 (FLU-15).
Stokes drag F=6πηrv (Re≪1 only, FLU-08 states it); terminal velocity from mg−F_b=F_d.
Quadratic drag as §3. Magnus lift model: F_L=½ρv²A·C_L with C_L from spin ratio S=ωr/v,
C_L≈min(0.6, 1.6S/(2+S)) empirical curve in config, labeled Approximate (FLU-09).
Surface tension: capillary rise h=2γcosθ/(ρgr), γ_water=0.0728 N/m at 20 °C.
Shallow-water wave speed √(gh); deep-water phase speed √(gλ/2π); Green's law A∝h^−¼ (FLU-11).
SPH model parameters (kernel, rest density, stiffness, viscosity coefficient) are config with
units and a "vs real water" note; SPH pressure from equation of state p=k(ρ−ρ₀) is a numerical
device and the inspector says exactly that.

## 6. Waves, sound, optics

Wave: v=fλ, ω=2πf, k=2π/λ, y=A·sin(kx−ωt+φ). String: v=√(T/μ), harmonics f_n=n·v/2L
(both ends fixed), closed tube f_n=(2n−1)v/4L. Speed of sound in air v≈331.3√(1+T_C/273.15)
m/s (≈343 at 20 °C); in ideal gas v=√(γRT/M). Intensity I=P/4πr²; level β=10·log₁₀(I/I₀) dB,
I₀=10⁻¹² W/m². Doppler (sound): f′=f(v±v_obs)/(v∓v_src), signs defined on card; Mach cone
sinμ=1/M. Beats f_beat=|f₁−f₂|.

Optics: reflection θ_i=θ_r; Snell n₁sinθ₁=n₂sinθ₂; critical angle θ_c=asin(n₂/n₁) (n₁>n₂);
refractive indices (589 nm, presets): vacuum 1, air 1.0003, water 1.333, crown glass 1.52,
flint 1.62, diamond 2.42. Cauchy model for dispersion n(λ)=A+B/λ² with per-glass A,B in
config (WAV-11). Thin lens 1/f=1/d_o+1/d_i, m=−d_i/d_o, lensmaker
1/f=(n−1)(1/R₁−1/R₂) (sign convention documented in code + Advanced card). Mirror equation
same form, f=R/2. Telescope angular magnification M≈−f_obj/f_eye; microscope
M≈−(L/f_obj)(250 mm/f_eye) with tube length L stated.

Interference/diffraction (Fraunhofer): double-slit maxima d·sinθ=mλ, fringe spacing on screen
Δy=λL/d (small angle); single-slit minima a·sinθ=mλ (m≠0), intensity I=I₀(sinc β)²,
β=(πa/λ)sinθ; grating d·sinθ=mλ with principal maxima sharpening as N slits grows;
thin-film (Advanced/sandbox): 2nt=(m+½)λ reflected maxima (one phase flip). Malus I=I₀cos²θ.
Brewster angle tanθ_B=n₂/n₁ (sandbox/Advanced). Rayleigh scattering ∝1/λ⁴ (sky color card,
WAV-11 extension). Visible spectrum 380–750 nm for color mapping; wavelength→RGB approximation
is a display mapping, labeled as such, never used in physics.

## 7. Electricity and magnetism

Charge/current: I=dQ/dt; Ohm's law V=IR; resistivity R=ρL/A (copper ρ=1.68×10⁻⁸ Ω·m at 20 °C,
temperature coefficient α=0.00393/K). Series R=ΣRᵢ; parallel 1/R=Σ1/Rᵢ. Power P=VI=I²R=V²/R.
Kirchhoff: ΣI=0 at node, ΣV=0 around loop (MNA solves generally; these are the checks).
Voltage divider V_out=V_in·R₂/(R₁+R₂) unloaded. RC: τ=RC, charging V=V₀(1−e^(−t/τ)),
discharging V=V₀e^(−t/τ). RL: τ=L/R, I=I₀(1−e^(−t/τ)). LC resonance f₀=1/(2π√(LC)),
ω₀=1/√(LC). AC: V_rms=V_peak/√2; capacitive reactance X_C=1/ωC, inductive X_L=ωL;
impedance Z=√(R²+(X_L−X_C)²), phase tanφ=(X_L−X_C)/R (Advanced/sandbox; beginner AC is
ELM-18/19 qualitative + RMS).

Fields: Coulomb F=k_e q₁q₂/r²; E=F/q; point charge E=k_e q/r²; potential V=k_e q/r;
U=qV; uniform field E=V/d (plates). Capacitance C=Q/V; parallel plate C=ε₀κA/d;
energy U=½CV²=½QV; series 1/C=Σ1/Cᵢ, parallel C=ΣCᵢ. Dielectric constants κ presets:
vacuum 1, air 1.0006, paper 3.5, glass 5–10 (use 7, labeled typical), water 80 (static;
card notes frequency dependence if asked in Advanced).
Magnetism: wire B=μ₀I/2πr; loop center B=μ₀I/2R; solenoid B=μ₀nI (inside, long);
force on wire F=ILB·sinθ; Lorentz F=q(E+v×B); cyclotron radius r=mv⊥/|q|B,
frequency f=|q|B/2πm. Faraday EMF=−N·dΦ_B/dt, Φ_B=BAcosθ; motional EMF=BLv.
Inductance energy U=½LI². Transformer (ideal): V₂/V₁=N₂/N₁, I₂/I₁=N₁/N₂, P preserved;
real model adds core/copper loss coefficients in config (ELM-19, labeled).
EM wave: c=fλ, E=cB (vacuum amplitudes), Poynting S=EB/μ₀ (Advanced).
Semiconductor: LED forward voltage presets (red 2.0 V, green 2.2 V, blue/white 3.2 V),
diode Shockley I=I_s(e^(V/nV_T)−1), V_T=k_BT/e≈25.7 mV at 300 K; MNA iterates with limiting.

Circuit solver guards: gmin=10⁻¹² S leakage to ground for floating nodes; current cap and
fuse I²t model in config; short circuit = fuse event + message, never ∞/NaN. Solver residual
|Ax−b| checked in tests for every shipped circuit scene.

## 8. Thermodynamics

Ideal gas pV=Nk_BT=nRT; kinetic theory: mean KE per particle (3/2)k_BT, v_rms=√(3k_BT/m),
mean speed √(8k_BT/πm), most probable √(2k_BT/m); Maxwell–Boltzmann speed distribution
f(v)=4π(m/2πk_BT)^{3/2}v²e^(−mv²/2k_BT). Equipartition: ½k_BT per quadratic degree of freedom.
First law ΔU=Q−W (physics sign convention, W = work done *by* gas — stated everywhere;
chemistry convention never mixed in). Heat capacity: C_V=(f/2)R per mole (f=3 monatomic,
5 diatomic at room T), C_p=C_V+R, γ=C_p/C_V (5/3, 7/5). Adiabatic: pV^γ=const, TV^(γ−1)=const.
Isothermal work W=nRT·ln(V₂/V₁); isobaric W=pΔV; isochoric W=0.
Calorimetry Q=mcΔT; specific heats J/(kg·K): water 4186, ice 2090, steam 2010, aluminium 897,
iron 450, copper 385, lead 128. Latent heats: water L_f=3.34×10⁵ J/kg, L_v=2.26×10⁶ J/kg.
Conduction q=kAΔT/L; k W/(m·K): copper 401, aluminium 237, iron 80, glass 1.0, wood 0.15,
styrofoam 0.033, air 0.026. Radiation P=σεAT⁴; Wien λ_max=b/T. Thermal expansion
ΔL=αLΔT; α /K: steel 12×10⁻⁶, aluminium 23×10⁻⁶, copper 17×10⁻⁶, glass 9×10⁻⁶, invar 1×10⁻⁶.
Engines: η=W/Q_h; Carnot η=1−T_c/T_h; Otto η=1−r^(1−γ); refrigerator COP=Q_c/W,
max T_c/(T_h−T_c); heat pump COP=Q_h/W=COP_fridge+1. Entropy ΔS=∫dQ_rev/T;
free expansion ΔS=nR·ln(V₂/V₁); mixing ΔS from microstates S=k_B·lnΩ (THM-15).
Rayleigh number Ra=gβΔTL³/(να), onset ≈1708 for rigid–rigid layer (FLU-16/THM-07, stated).
Brownian ⟨x²⟩=2Dt (1D), Stokes–Einstein D=k_BT/6πηr (THM-16).

## 9. Relativity

β=v/c, γ=1/√(1−β²). Time dilation Δt=γΔt₀; length contraction L=L₀/γ (motion direction only);
relativistic Doppler (approaching) f′=f√((1+β)/(1−β)); transverse Doppler f′=f/γ (Advanced).
Velocity addition u=(u′+v)/(1+u′v/c²). Momentum p=γmv; total energy E=γmc²;
KE=(γ−1)mc²; invariant E²=(pc)²+(mc²)². Spacetime interval s²=c²Δt²−Δx²−Δy²−Δz²
(+−−− signature, stated once and used consistently). Lorentz transform:
x′=γ(x−vt), t′=γ(t−vx/c²). Gravitational redshift (Schwarzschild, static emitter/observer):
f_obs/f_emit=√((1−R_s/r_emit)/(1−R_s/r_obs)). Muon: τ₀=2.197 µs, survival
N=N₀e^(−t/γτ₀) in Earth frame (REL-10). Low-speed limits must reduce to Newton: test asserts
γ−1≈β²/2 at β=10⁻⁴ within 10⁻⁸ relative — guards against formula typos.

## 10. Quantum

Photon E=hf=hc/λ, p=h/λ. Photoelectric KE_max=hf−φ; work functions eV: cesium 2.1,
potassium 2.3, sodium 2.36, zinc 4.3, copper 4.7, platinum 6.35 (presets, labeled typical —
real values vary with surface, card says so). de Broglie λ=h/p. Particle in box
E_n=n²h²/8mL², ψ_n=√(2/L)·sin(nπx/L). Harmonic oscillator E_n=(n+½)ħω (sandbox/Advanced).
Tunneling (rectangular barrier, E<V): κ=√(2m(V−E))/ħ, transmission
T≈[1+V²sinh²(κa)/(4E(V−E))]⁻¹, thick-barrier T∝e^(−2κa). Uncertainty ΔxΔp≥ħ/2,
ΔEΔt≥ħ/2 (energy–time form labeled heuristic in card). Hydrogen levels E_n=−13.6 eV/n²
(more precisely −13.6057 eV with reduced mass; code uses Rydberg formula
1/λ=R_H(1/n₁²−1/n₂²), R_H=1.0967758×10⁷ m⁻¹). Balmer lines: Hα 656.3 nm, Hβ 486.1,
Hγ 434.0, Hδ 410.2. Sodium D lines 589.0/589.6 nm. Planck spectrum
B_λ(T)=(2hc²/λ⁵)/(e^(hc/λk_BT)−1). Spin-½ Stern–Gerlach: two outcomes, probabilities
cos²(θ/2)/sin²(θ/2) for analyzer at angle θ (QNT-08). Double-slit probability with
which-path marking interpolates by distinguishability D: visibility V=√(1−D²) (QNT-01/09
model, stated as the standard complementarity relation).

## 11. Numerical methods and error honesty

| Solver | Method | Error behavior (documented in-app Advanced) |
|---|---|---|
| Rigid bodies (Rapier) | Semi-implicit Euler, fixed dt 1/120 s default (60/240 selectable), CCD on fast bodies | Energy drift small; restitution/friction are constraint approximations |
| N-body | Leapfrog (2nd order) default; Yoshida 4th in Advanced | Bounded energy oscillation, no secular drift if dt resolves periapsis |
| SPH fluids | Weakly compressible SPH, dt from CFL condition | Approximate; density variation target <1% |
| Wave tank | Explicit finite-difference wave equation, absorbing boundaries | Numerical dispersion at coarse grid; grid size by tier |
| Circuits | MNA + Newton iteration for diodes | Residual checked; gmin leakage stated |
| Fields | Analytic superposition | Exact for stated sources; line seeding is visualization |
| Wavefunction | Analytic ψ for box/barrier states; packet propagation spectral (FFT) if used | Exact for eigenstates; sampling noise in dots is statistics, labeled |

Rules: fixed-timestep accumulation with render interpolation (doc 09); no solver reads wall
clock; seeded RNG everywhere randomness appears (same seed ⇒ same run, hash-checked in tests);
NaN/∞ guard per step in dev builds and a graceful "simulation reset" path in release — a NaN
reaching the renderer is a release-blocking bug. Extreme inputs clamp with a human explanation
(doc 02), and the clamp values live in config next to the variable definition.

## 12. Validation values (test vectors — CI must reproduce)

Headless scene runs compare against these numbers; tolerances include solver error, not wishful
thinking. `g=9.81` unless stated. Each vector names its experiment.

| # | Case | Expected | Tolerance |
|---|---|---|---|
| V01 | MEC-03: v₀=20 m/s, θ=45°, level | R=40.77 m, H=10.19 m, T=2.884 s | ±1.5% |
| V02 | MEC-03: θ=30° vs 60°, v₀=20 | Equal ranges 35.31 m | ±1.5%, pair diff <0.5% |
| V03 | MEC-01: drop 10 m vacuum | t=1.428 s, impact v=14.01 m/s | ±1% |
| V04 | MEC-02: solid sphere, θ=30° ramp | a=(5/7)g·sin30°=3.504 m/s² | ±3% |
| V05 | MEC-10: L=1.00 m pendulum, small angle | T=2.006 s | ±0.5% |
| V06 | MEC-10: L=0.994 m | T=2.000 s (seconds pendulum) | ±0.5% |
| V07 | MEC-12: m=0.5 kg, k=50 N/m | T=0.628 s, f=1.592 Hz | ±1% |
| V08 | MEC-07: m₁=m₂, v₁=3, v₂=0 elastic | v₁′=0, v₂′=3 m/s; KE conserved | ±1% |
| V09 | MEC-08: m₁=m₂=1 kg, v₁=4, v₂=0 stick | v′=2 m/s, KE 8 J→4 J | ±1% |
| V10 | MEC-19: m₁=3, m₂=2 kg | a=1.962 m/s², T=23.54 N | ±1% |
| V11 | MEC-18: hoop vs solid sphere, 30° | a_hoop=2.453, a_sphere=3.504 m/s² | ±3% |
| V12 | GRV-01: Earth surface circular orbit (idealized) | v=7.91 km/s, T=84.4 min | ±1% |
| V13 | GRV-04: Earth escape | v_esc=11.19 km/s | ±1% |
| V14 | GRV-03: a=1 AU around 1 M☉ | T=365.25 d (with M⊕ included, ±0.1%) | ±0.5% |
| V15 | GRV-06: equal 1 M☉, separation 1 AU | T=0.707 yr | ±1% |
| V16 | FLU-01: ρ_obj=600, ρ_fluid=1000 | 60% submerged at rest | ±3% |
| V17 | FLU-03: water, h=10 m | Δp=98.1 kPa | ±2% |
| V18 | FLU-05: hole h=0.80 m below surface | jet v=3.96 m/s | ±10% (SPH) |
| V19 | FLU-04: A₂/A₁=50, F₁=20 N | F₂=1000 N | ±2% |
| V20 | WAV-05: string L=0.65 m, v=520 m/s | f₁=400 Hz | ±1% |
| V21 | WAV-15: λ=650 nm, d=0.25 mm, L=1 m | Δy=2.6 mm | ±2% |
| V22 | WAV-09: air→water, θ₁=45° | θ₂=32.1° | ±0.5° |
| V23 | WAV-10: water→air critical angle | θ_c=48.6° | ±0.5° |
| V24 | WAV-12: f=0.10 m, d_o=0.30 m | d_i=0.15 m, m=−0.5 | ±1% |
| V25 | WAV-07: source 34.3 m/s toward observer, f=440 | f′=489 Hz (v_sound=343) | ±1% |
| V26 | ELM-02: V=12 V, R=100 Ω | I=0.12 A, P=1.44 W | exact solver |
| V27 | ELM-06: R=10 kΩ, C=100 µF | τ=1.00 s; 63.2% at t=τ | ±1% |
| V28 | ELM-12: A=0.01 m², d=1 mm, κ=1 | C=88.5 pF | ±1% |
| V29 | ELM-14: proton, v=10⁶ m/s, B=0.1 T | r=0.104 m | ±1% |
| V30 | ELM-19: N₂/N₁=0.1, V₁=230 V rms | V₂=23 V rms (ideal, unloaded) | ±2% |
| V31 | THM-01: 1 mol, 300 K, 0.024 m³ | p=103.9 kPa | ±3% (particle noise, averaged) |
| V32 | THM-02: N₂ at 300 K | v_rms=517 m/s | ±3% |
| V33 | THM-12: T_h=600 K, T_c=300 K | η_Carnot=50% | ±0.5% |
| V34 | THM-13: r=10, γ=1.4 | η_Otto=60.2% | ±0.5% |
| V35 | THM-09: melt 1 kg ice at 0 °C | Q=334 kJ plateau | ±2% |
| V36 | REL-01: β=0.8 | γ=1.667 | exact formula |
| V37 | REL-05: 0.9c ⊕ 0.9c | 0.99448c | exact formula |
| V38 | REL-10: muon β=0.995, from 10 km | γ≈10.0; survival ≈ e^(−10000/(0.995c·γ·2.197µs))≈22% vs ~0% classical | ±2 pts |
| V39 | QNT-02: electron, L=1 nm | E₁=0.376 eV | ±1% |
| V40 | QNT-04: sodium φ=2.36 eV, λ=400 nm | KE_max=0.74 eV; λ=600 nm: no emission | ±2% |
| V41 | QNT-05: Balmer Hα | 656.3 nm | ±0.5 nm |
| V42 | QNT-03: electron, V−E=1 eV, a=1 nm | T≈e^(−2κa), κ=5.12 nm⁻¹, T≈3.6×10⁻⁵ | order-of-magnitude ±30% |
| V43 | ELM-10: q₁=q₂=1 µC, r=0.1 m | F=0.899 N | ±1% |
| V44 | MEC-14: r=50 m, v=20 m/s banked | θ=39.2° | ±1° |
| V45 | THM-08: T=5800 K (Sun-like) | λ_max=500 nm; σT⁴=64.2 MW/m² | ±1% |

Tolerance policy: Exact-label experiments ≤1.5% (usually ≤1%); Approximate ≤10% with the
reason printed in the test; Visual-model rows validate the *displayed formula*, not pixels.
Tightening a tolerance requires evidence (solver improvement), loosening requires a written
justification in the commit — never edit a tolerance just to go green.

## 13. Significant figures, rounding, and display honesty

- Readouts never show more precision than the model earns: SPH pressure shows 2 sig figs,
  analytic γ shows 4, measured-vs-formula error % shows 1 decimal.
- Rounding is half-up for display; internal state is never rounded.
- A value that is a preset/typical (friction, work function, κ) carries a "typical" chip in
  the inspector; a value that is exact (c, e) carries no chip — the absence is the signal,
  explained once in the About/science page.
- Uncertainty in school mode (doc 19): error bars from repeated measurement spread, labeled
  as spread, not instrument precision, unless the experiment defines an instrument model.

## 14. Coordinate systems and sign conventions

- World: right-handed, +Y up, metres. Gravity default (0, −9.81, 0) m/s². Camera-independent:
  "left/right" never appears in physics code or saved scenes.
- 2D lab views (ripple tank, circuits, PV diagrams) are projections of the same state, not a
  separate simulation; a body has one position, drawn two ways.
- Angles measured from +X axis, counter-clockwise positive in XY plane; compass/heading
  displays (ELM-13) convert at display only. Projectile angle θ is above horizontal.
- Circuit current sign: conventional current (+ charge flow) everywhere; electron-flow view is
  an Advanced toggle that flips dot direction and labels itself — default never flips silently.
- Thermodynamics first law ΔU=Q−W with W by the gas (§8); heat into system Q>0.
- Optics: light travels left→right on the bench; distances measured from lens/mirror;
  real-is-positive convention for d_i in beginner UI, Cartesian sign convention in Advanced,
  with the conversion shown — mixing them in one readout is a bug class with a test.
- Relativity signature +−−− (§9); β signed by direction where relevant.
- Charge sign, field direction (force on positive test charge), and right-hand rule for B are
  drawn with the same arrow conventions in every lab (doc 13 vector legend).

## 15. Dimensional analysis (CI-checked)

Every formula added to code carries units in its type or a doc comment; a unit-algebra test
helper (`expectUnit`) verifies derived quantities. Reference dimensions:

| Quantity | SI unit | Base dimensions |
|---|---|---|
| Force | N | kg·m·s⁻² |
| Energy/work | J | kg·m²·s⁻² |
| Power | W | kg·m²·s⁻³ |
| Pressure | Pa | kg·m⁻¹·s⁻² |
| Momentum | kg·m/s | kg·m·s⁻¹ |
| Torque | N·m | kg·m²·s⁻² (never written J — same dimensions, different meaning) |
| Angular momentum | kg·m²/s | kg·m²·s⁻¹ |
| Charge | C | A·s |
| Voltage | V | kg·m²·s⁻³·A⁻¹ |
| Resistance | Ω | kg·m²·s⁻³·A⁻² |
| Capacitance | F | kg⁻¹·m⁻²·s⁴·A² |
| Inductance | H | kg·m²·s⁻²·A⁻² |
| Magnetic field | T | kg·s⁻²·A⁻¹ |
| Entropy / heat capacity | J/K | kg·m²·s⁻²·K⁻¹ |
| Viscosity (dynamic) | Pa·s | kg·m⁻¹·s⁻¹ |
| Surface tension | N/m | kg·s⁻² |

Dimensional sanity is also a teaching tool: Advanced "check the units" mode lets users tap a
formula and see both sides reduce to the same base dimensions.

## 16. Graphs, fitting, and measurement math (doc 19 implementation)

- Linear fit: least squares y=a+bx, report a, b with standard errors; R² shown but never as
  the sole quality claim (residual plot available in Advanced).
- Power-law fit (Kepler GRV-03, pendulum T vs L): fit in log–log space, slope = exponent,
  intercept reported with units; the expected exponent (1.5, 0.5) is a validation target.
- Exponential fit (RC discharge, damping envelope, radioactive-style decay in sandbox):
  fit ln y vs t; time constant τ=−1/slope.
- Sinusoid fit (oscillations): amplitude/phase/frequency by least squares with frequency
  seeded from zero-crossing estimate; guards against aliasing when sample rate < 10×f
  (warns instead of fitting garbage).
- Error propagation for derived readouts: σ_f²=Σ(∂f/∂xᵢ)²σᵢ² for independent inputs;
  used in school-mode error bars; correlated inputs stated as ignored.
- Averaging windows (pressure, period, fps) are explicit config with the window shown in
  Advanced; a readout that silently averages is a bug.
- CSV export: full double precision, SI, header with units + experiment ID + parameters +
  app version + seed, so any exported file can reproduce its run.

## 17. Worked examples (also used as tutorial numbers)

1. **Projectile (MEC-03):** v₀=20 m/s, θ=45°, g=9.81 → R=20²·sin90°/9.81=40.77 m.
   At θ=30°: R=400·sin60°/9.81=35.31 m; θ=60° identical (sin120°=sin60°).
2. **Pendulum (MEC-10):** L=1 m → T=2π√(1/9.81)=2.006 s. On Moon g=1.62 → T=4.93 s.
3. **Orbit (GRV-01):** Earth GM=3.986×10¹⁴ m³/s², r=6.371×10⁶ m → v=√(GM/r)=7.91 km/s;
   escape √2× that = 11.19 km/s.
4. **Buoyancy (FLU-01):** wood ρ=500 in water → half submerged; in honey ρ=1420 → 35%.
5. **Lens (WAV-12):** f=10 cm, object 30 cm → image 15 cm, m=−0.5 (inverted, half size).
6. **RC (ELM-06):** R=10 kΩ, C=100 µF → τ=1 s; after 3 s, 95.0% charged.
7. **Gas (THM-01):** 1 mol at 300 K in 24 L → p=nRT/V=103.9 kPa ≈ 1.03 atm.
8. **Carnot (THM-12):** steam 600 K, condenser 300 K → η_max=50%; real plants ~35–40%
   (card says why: irreversibility, not bad engineering).
9. **Relativity (REL-01):** β=0.8 → γ=1/√(1−0.64)=1.667; ship clock ticks 6 s per 10 s Earth.
10. **Photoelectric (QNT-04):** λ=400 nm → E=hc/λ=3.10 eV; sodium φ=2.36 eV →
    KE_max=0.74 eV; λ=600 nm → 2.07 eV < φ, no emission at any intensity.

These ten appear verbatim (fa/en) in tutorials; if a constant or formula changes, this section
and the tutorial strings change in the same commit — grep for the numbers before merging.

## 18. What we deliberately do not compute

Honesty includes scope: no Navier–Stokes turbulence closure (FLU is SPH + analytic models),
no general-relativistic dynamics (REL/GRV visuals use Schwarzschild formulas only where
stated), no many-body quantum chemistry, no material fracture mechanics beyond impulse
thresholds, no real ephemeris (solar system is Keplerian elements, labeled). Each lab's
"science page" lists its models, equations, and these limits in plain fa/en — written from
this document, reviewed whenever a solver changes.

## 19. Solver parameter defaults (config, with units)

Every value below lives in typed config with these defaults; Advanced UI edits them per
scene; changing a default requires a validation-vector run and a note here.

| Parameter | Default | Unit / note |
|---|---|---|
| Simulation timestep | 1/120 | s (60/240 selectable) |
| Gravity (Earth scenes) | 9.81 | m/s² |
| Rigid-body solver iterations | 8 velocity / 4 position | Rapier config |
| Restitution default (steel) | 0.85 | dimensionless, per material pair |
| Linear/angular damping | 0 / 0.01 | 1/s; damping is never hidden physics |
| N-body softening ε | 10⁻³ × scene scale | m, displayed in Advanced |
| Barnes–Hut θ | 0.5 | dimensionless |
| SPH rest density | 1000 | kg/m³ (water scenes) |
| SPH stiffness k (EOS) | tuned for <1% density variation | Pa per (kg/m³), numerical device |
| SPH viscosity coefficient | scene preset | labeled vs real water η=1.0×10⁻³ Pa·s |
| Wave-tank grid | 256² Medium, 128² Potato, 512² High | cells |
| Circuit gmin | 10⁻¹² | S |
| Fuse default rating | 5 A, I²t model | A |
| Gas-box particle count | 600 Medium (200 Potato, 2000 High) | labeled vs real N |
| Snapshot ring buffer | 30 s at 10 Hz | timeline scrubber |
| Impulse pad cap | 200 | N·s |
| β slider max | 0.999999 | γ≈707, log scale near 1 |

## 20. Formula-to-code traceability

Each solver module header cites the deep/12 sections it implements; each validation vector
V01–V45 maps to a named test (`validation/V01-projectile-range` etc.). The content validator
checks that every experiment's `validation.ref` resolves to a vector or a named qualitative
check. A formula change without a vector update fails review. This traceability is what
makes "honest physics" auditable instead of a slogan.
