/* Petro Space Program — seed tech tree (amateur / high-power rocketry & aerospace engineering).
 * Node-like objects: id, title, category, icon, description, requires, tags.
 * The store fills in status / unlockedAt / pos / custom / log defaults. See SPEC.md.
 * IDs are part of users' saved data: NEVER rename or remove an id (add new nodes instead). */
(function (PSP) {
  'use strict';

  PSP.SEED = [
    /* ------------------------------------------------------------------ Foundations */
    {
      id: 'rocketry-fundamentals', title: 'Rocketry Fundamentals', category: 'foundations', icon: '🚀',
      description: 'Newton\'s third law, thrust, total impulse (N·s), specific impulse and the Tsiolkovsky rocket equation Δv = Isp·g₀·ln(m₀/m_f). Learn to reason about mass ratio, thrust-to-weight (aim for ≥5:1 off the pad) and why a heavier rocket on the same motor flies lower and slower off the rail.',
      requires: [], tags: ['basics', 'rocket-equation', 'impulse']
    },
    {
      id: 'engineering-math', title: 'Engineering Mathematics', category: 'foundations', icon: '📐',
      description: 'Calculus, ODEs, linear algebra, numerical methods (Euler/RK4 integration) and basic statistics. These are the tools behind trajectory codes, structural sizing, control design and separating signal from noise in flight data.',
      requires: [], tags: ['math', 'calculus', 'linear-algebra']
    },
    {
      id: 'physics-mechanics', title: 'Newtonian Mechanics & Dynamics', category: 'foundations', icon: '🍎',
      description: 'Free-body diagrams, rigid-body rotation, moments of inertia and equations of motion. Needed to reason about stability, staging loads, parachute opening shock, and anything that spins, cones or tumbles.',
      requires: ['engineering-math'], tags: ['physics', 'dynamics', 'statics']
    },
    {
      id: 'thermodynamics', title: 'Thermodynamics', category: 'foundations', icon: '🌡️',
      description: 'Energy conservation, ideal-gas behavior, enthalpy, specific-heat ratio (γ) and isentropic processes. Flame temperature, characteristic velocity (c*), chamber pressure and nozzle expansion all follow from these relations — and so does ejection-charge sizing.',
      requires: ['physics-mechanics'], tags: ['thermo', 'ideal-gas', 'energy']
    },
    {
      id: 'fluid-mechanics', title: 'Fluid Mechanics', category: 'foundations', icon: '💧',
      description: 'Bernoulli, viscosity, Reynolds number, boundary layers, pipe flow and minor losses. The foundation for skin-friction drag, plumbing line sizing and orifice/injector flow (ṁ = Cd·A·√(2ρΔP)).',
      requires: ['thermodynamics'], tags: ['fluids', 'bernoulli', 'boundary-layer']
    },
    {
      id: 'compressible-flow', title: 'Compressible Flow & Gas Dynamics', category: 'foundations', icon: '💨',
      description: 'Mach number, choked flow, area–Mach relations, normal and oblique shocks and Prandtl–Meyer expansion. Governs both converging–diverging nozzle performance and supersonic flight of the airframe.',
      requires: ['fluid-mechanics'], tags: ['gas-dynamics', 'shocks', 'mach']
    },
    {
      id: 'heat-transfer', title: 'Heat Transfer', category: 'foundations', icon: '♨️',
      description: 'Conduction, convection and radiation, including the Bartz correlation for rocket-chamber convective heating and transient heat soak. Essential for nozzle/throat erosion, liner and insulator sizing, cooled engines and aerodynamic heating above ~Mach 3.',
      requires: ['thermodynamics', 'fluid-mechanics'], tags: ['thermal', 'convection', 'bartz']
    },
    {
      id: 'materials-science', title: 'Materials Science', category: 'foundations', icon: '🔬',
      description: 'Stress–strain behavior, yield vs. ultimate strength, fatigue, temperature derating and material selection for 6061-T6 aluminum, steels, phenolics, plywood and fiber composites. Knowing why parts fail (and why brittle materials like PVC are banned for motor cases) is how you design them not to.',
      requires: ['physics-mechanics'], tags: ['materials', 'strength', 'fatigue']
    },
    {
      id: 'control-theory', title: 'Control Theory', category: 'foundations', icon: '🎛️',
      description: 'Feedback loops, PID tuning, transfer functions, state-space models and gain/phase margins. Required before any actuator is allowed to steer, brake or throttle a rocket — a well-tuned loop on the bench can still go unstable as dynamic pressure changes in flight.',
      requires: ['engineering-math', 'physics-mechanics'], tags: ['controls', 'pid', 'state-space']
    },

    /* ------------------------------------------------------------------ Aerodynamics */
    {
      id: 'stability-cp-cg', title: 'Stability: CP, CG & Static Margin', category: 'aerodynamics', icon: '⚖️',
      description: 'A rocket is statically stable when its center of pressure (CP) sits behind its center of gravity (CG), typically by 1–2 body calibers measured with the motor loaded. Estimate CP with the Barrowman equations or OpenRocket, find CG by balancing the finished rocket, and remember that over-stable rockets weathercock into the wind.',
      requires: ['rocketry-fundamentals', 'physics-mechanics'], tags: ['stability', 'barrowman', 'calibers']
    },
    {
      id: 'fin-design', title: 'Fin Design & Planform', category: 'aerodynamics', icon: '🦈',
      description: 'Choosing fin count (3 or 4), planform, sweep, thickness and edge profile to balance stability, drag, flutter margin and landing survivability. Trapezoidal and clipped-delta fins dominate high-power designs; rounded or beveled leading edges cut drag noticeably.',
      requires: ['stability-cp-cg'], tags: ['fins', 'planform', 'airfoil']
    },
    {
      id: 'drag-estimation', title: 'Drag Estimation', category: 'aerodynamics', icon: '📉',
      description: 'Breaking total drag into skin-friction, pressure, base, parasitic (rail buttons, launch lugs) and interference components to build a Cd-versus-Mach curve. Drag is the biggest uncertainty in apogee prediction — surface finish and fin edges routinely move it 10–20%.',
      requires: ['stability-cp-cg', 'fluid-mechanics'], tags: ['drag', 'cd', 'apogee']
    },
    {
      id: 'transonic-aerodynamics', title: 'Transonic & Supersonic Aerodynamics', category: 'aerodynamics', icon: '🌊',
      description: 'Drag rise near Mach 1, shock formation, wave drag and the rearward-then-forward CP movement at supersonic speeds. Rockets crossing Mach 1 must stay stable through the transition, and nose-cone shape (Von Kármán/LD-Haack, ogive) matters far more than at subsonic speeds.',
      requires: ['compressible-flow', 'drag-estimation'], tags: ['supersonic', 'transonic', 'wave-drag']
    },
    {
      id: 'fin-flutter-analysis', title: 'Fin Flutter Analysis', category: 'aerodynamics', icon: '〰️',
      description: 'Aeroelastic flutter can shred fins at high dynamic pressure, usually near max velocity at low altitude. Use the NACA TN-4197 flutter-boundary method (with the material\'s shear modulus and fin thickness ratio) to compare predicted flutter speed against max flight speed with a healthy margin, and stiffen with thicker fins or tip-to-tip layups if it\'s close.',
      requires: ['fin-design', 'transonic-aerodynamics', 'materials-science'], tags: ['flutter', 'aeroelasticity', 'fins']
    },
    {
      id: 'airbrakes', title: 'Active Airbrakes', category: 'aerodynamics', icon: '🪭',
      description: 'Deployable drag surfaces commanded by the flight computer after burnout to bleed energy and hit a target apogee. Requires a real-time apogee predictor fed by a filtered altitude/velocity estimate, plus actuators that survive the loads and fail retracted.',
      requires: ['flight-computers', 'kalman-filtering', 'drag-estimation'], tags: ['active-control', 'apogee-targeting', 'drag']
    },

    /* ------------------------------------------------------------------ Structures */
    {
      id: 'airframe-construction', title: 'Airframe Construction', category: 'structures', icon: '🧻',
      description: 'Building body tubes, couplers, centering rings, bulkheads and fin attachments from cardboard, phenolic, Blue Tube and aircraft plywood with epoxy. Square, aligned joints, proper fillets and sanded fin edges are what make a rocket fly straight and survive repeated flights.',
      requires: ['rocketry-fundamentals'], tags: ['airframe', 'build', 'epoxy']
    },
    {
      id: 'motor-retention', title: 'Motor Mounts & Retention', category: 'structures', icon: '🔒',
      description: 'Designing the motor mount tube, centering rings and thrust ring so motor thrust goes cleanly into the airframe, plus positive retention (screw-on retainers like Aero Pack, clip/hook retainers or a bolted flange) so the casing can\'t be ejected at deployment. A loose motor is a lost reload casing — or a lawn dart.',
      requires: ['airframe-construction', 'solid-motor-fundamentals'], tags: ['motor-mount', 'retainer', 'thrust-ring']
    },
    {
      id: 'fin-can-construction', title: 'Fin Can & Through-the-Wall Fins', category: 'structures', icon: '🧩',
      description: 'Through-the-wall fin tabs bonded to the motor mount with internal and external epoxy fillets, using a printed or laser-cut jig to hold precise alignment while curing. The standard construction for fins that survive high-power boost, transonic loads and hard landings.',
      requires: ['fin-design', 'airframe-construction'], tags: ['fins', 'fillets', 'ttw']
    },
    {
      id: 'composite-airframes', title: 'Composite Airframes', category: 'structures', icon: '🧵',
      description: 'Fiberglass and carbon-fiber body tubes, fins and nose cones that survive high Mach and hard landings. Includes tip-to-tip fin reinforcement, choosing laminate schedules and keeping carbon away from GPS/telemetry antennas (it blocks RF).',
      requires: ['materials-science', 'composite-layup', 'fin-can-construction'], tags: ['carbon-fiber', 'fiberglass', 'airframe']
    },
    {
      id: 'interstages', title: 'Interstages', category: 'structures', icon: '🔗',
      description: 'The structural coupling between booster and sustainer: tight-tolerance couplers, drag separation or pyrotechnic/mechanical separation, and wiring passthroughs for staging electronics. It must carry boost loads and bending yet release cleanly every time.',
      requires: ['composite-airframes', 'cad-design'], tags: ['staging', 'separation', 'coupling']
    },
    {
      id: 'pressure-vessel-design', title: 'Pressure Vessel Design', category: 'structures', icon: '🛢️',
      description: 'Hoop and longitudinal stress (σ = P·r/t), bulkhead and closure design, snap-ring or radial-bolt retention (bolt shear, bearing and tear-out), and O-ring gland sizing. Typical practice is a design burst of at least 1.5–2× maximum expected operating pressure (MEOP); applies to motor cases and propellant tanks alike.',
      requires: ['materials-science', 'engineering-math'], tags: ['pressure', 'hoop-stress', 'safety-factor']
    },
    {
      id: 'custom-high-pressure-tanks', title: 'Custom High-Pressure Tanks', category: 'structures', icon: '🧯',
      description: 'Designing, machining and qualifying flight-weight propellant and pressurant tanks rated for hundreds to thousands of psi, with O-ring sealed end caps and burst-disk or relief protection. Every tank is hydrostatically proof-tested before it ever sees nitrous, a cryogen or a pressurant.',
      requires: ['pressure-vessel-design', 'cnc-machining', 'hydrostatic-proof-testing'], tags: ['tanks', 'pressure', 'liquid']
    },
    {
      id: 'thermal-protection', title: 'Thermal Protection & Ablatives', category: 'structures', icon: '🛡️',
      description: 'Protecting nose tips, fin leading edges and airframes from aerodynamic heating at Mach 3+ with ablative coatings, high-temperature resins (phenolic, cyanate ester) and metallic tips. Standard epoxies soften near 60–120 °C, so spaceshot-class vehicles can lose fins without it.',
      requires: ['heat-transfer', 'composite-airframes', 'transonic-aerodynamics'], tags: ['tps', 'ablative', 'aero-heating']
    },

    /* ------------------------------------------------------------------ Propulsion */
    {
      id: 'solid-motor-fundamentals', title: 'Solid Motor Fundamentals', category: 'propulsion', icon: '🔥',
      description: 'Letter impulse classes (each letter doubles total impulse: H = 160–320 N·s up to O = 20,480–40,960 N·s), motor codes like H128W-14 (class, average thrust in N, propellant, delay in s), and single-use vs. reloadable APCP motors from AeroTech, Cesaroni and Loki. Use thrustcurve.org to pick motors by thrust curve, rail-exit speed and delay.',
      requires: ['rocketry-fundamentals'], tags: ['solid', 'motors', 'impulse-class']
    },
    {
      id: 'propellant-chemistry', title: 'Propellant Chemistry', category: 'propulsion', icon: '⚗️',
      description: 'Oxidizer/fuel ratios, APCP (ammonium perchlorate + HTPB binder + aluminum), sugar propellants such as KNSB, burn-rate law r = a·Pⁿ, and liquid/hybrid pairs like LOX/ethanol and N₂O/HTPB. Use CEA or ProPEP to get flame temperature, c* and Isp, and learn safe handling, storage and static-discharge precautions for energetic materials.',
      requires: ['thermodynamics', 'solid-motor-fundamentals'], tags: ['chemistry', 'apcp', 'oxidizer']
    },
    {
      id: 'grain-geometry', title: 'Grain Geometry & Burnback', category: 'propulsion', icon: '🍩',
      description: 'BATES, finocyl, moonburner and C-slot grains and how their burning surface evolves. Grain geometry shapes the thrust curve and sets Kn (burning area ÷ throat area), which controls chamber pressure; model it in openMotor or BurnSim before you cast anything.',
      requires: ['solid-motor-fundamentals', 'engineering-math'], tags: ['grain', 'bates', 'kn']
    },
    {
      id: 'nozzle-design', title: 'Nozzle Design (de Laval)', category: 'propulsion', icon: '⏳',
      description: 'Sizing throat and exit areas for chamber pressure and launch altitude, choosing expansion ratio and a ~12–15° conical divergence half-angle, and selecting graphite, phenolic or steel that resists erosion. Over-expanded nozzles at sea level lose thrust and can cause flow separation.',
      requires: ['compressible-flow', 'solid-motor-fundamentals'], tags: ['nozzle', 'expansion-ratio', 'throat']
    },
    {
      id: 'knsb-sugar-motors', title: 'KNSB Sugar Motors', category: 'propulsion', icon: '🍬',
      description: 'Potassium nitrate/sorbitol (≈65/35) "rocket candy" motors — the classic first experimental motor, documented in depth by Richard Nakka. Learn melt-casting, inhibiting grains, and Kn-based design (Isp ≈ 120–140 s); hygroscopic grains and casting voids are the main pitfalls, and every new design is static-fired before flight.',
      requires: ['propellant-chemistry', 'grain-geometry', 'nozzle-design'], tags: ['knsb', 'sugar-motor', 'experimental']
    },
    {
      id: 'research-solid-motors', title: 'Research Solid Motors (EX)', category: 'propulsion', icon: '🧪',
      description: 'Mixing, casting and curing your own APCP (or sugar) motors as Tripoli Research "EX" motors — only Tripoli members certified L2+ may build and fly them, at research launches, within their cert level. Covers formulation, 6061 aluminum cases (PVC is banned), liners and insulators, and the static-test discipline needed before flight; check local laws on oxidizer and motor manufacture.',
      requires: ['knsb-sugar-motors', 'static-fire-testing', 'l2-rocketry'], tags: ['tripoli-research', 'apcp', 'experimental']
    },
    {
      id: 'igniters', title: 'Igniters & Ignition Systems', category: 'propulsion', icon: '🎇',
      description: 'E-matches, pyrogen-dipped motor igniters (e.g. AeroTech FirstFire, CTI igniters) and head-end vs. nozzle-end ignition for large or long motors. Igniters go in only at the pad with the launch system disarmed; reliable ignition is the root of every launch and every static fire.',
      requires: ['solid-motor-fundamentals', 'electronics-basics'], tags: ['ignition', 'e-match', 'pyrogen']
    },
    {
      id: 'fluid-systems', title: 'Fluid Systems & Plumbing', category: 'propulsion', icon: '🚰',
      description: 'Valves, regulators, check valves, relief valves and burst disks, AN/JIC flare vs. NPT fittings, P&ID diagrams and line sizing. Oxidizer service (N₂O, LOX) demands oxygen-cleaned parts and compatible seals and lubricants — the plumbing is the backbone of hybrid and liquid engines.',
      requires: ['fluid-mechanics', 'shop-fundamentals'], tags: ['plumbing', 'p&id', 'valves']
    },
    {
      id: 'hybrid-motors', title: 'Hybrid Rocket Motors', category: 'propulsion', icon: '🌗',
      description: 'A liquid oxidizer — almost always self-pressurizing nitrous oxide — flowing through a solid fuel grain such as HTPB, paraffin or ABS, with regression rate driven by oxidizer flux (r = a·Gₒₓⁿ). Separate oxidizer and fuel make them simpler to store and transport than solids, but N₂O decomposition, contamination and fill/vent operations bring their own hazards.',
      requires: ['nozzle-design', 'fluid-systems', 'propellant-chemistry'], tags: ['hybrid', 'nitrous', 'paraffin']
    },
    {
      id: 'injector-design', title: 'Injector Design', category: 'propulsion', icon: '🚿',
      description: 'Impinging-doublet, pintle, coaxial-swirl and showerhead injectors sized for mass flow, pressure drop (≈15–25% of chamber pressure for stiffness) and atomization. The injector largely determines combustion efficiency and stability; orifice Cd must be measured, not assumed.',
      requires: ['fluid-systems', 'fluid-mechanics'], tags: ['injector', 'atomization', 'pintle']
    },
    {
      id: 'combustion-chamber-design', title: 'Combustion Chamber Design', category: 'propulsion', icon: '🫙',
      description: 'Sizing chamber volume from characteristic length (L*), contraction ratio and wall thickness using thermochemistry results from CEA or RPA. Balances complete combustion (high c* efficiency) against weight, heat load and burn time for uncooled hardware.',
      requires: ['nozzle-design', 'injector-design', 'propellant-chemistry'], tags: ['chamber', 'l-star', 'liquid']
    },
    {
      id: 'liquid-rocketry', title: 'Liquid Rocketry', category: 'propulsion', icon: '💧',
      description: 'Bringing tanks, valves, plumbing and an engine together into a bipropellant system (e.g. LOX/ethanol, N₂O/IPA or LOX/kerosene). The leap from solids to liquids is a leap in complexity, capability and safety discipline: written procedures, remote operations and abort plans.',
      requires: ['custom-high-pressure-tanks', 'fluid-systems'], tags: ['liquid', 'bipropellant', 'engine']
    },
    {
      id: 'pressure-fed-systems', title: 'Pressure-Fed Feed Systems', category: 'propulsion', icon: '🎈',
      description: 'Pushing propellants into the chamber with regulated helium or nitrogen (or blowdown/self-pressurizing nitrous). Simple and robust, but tank pressure must exceed chamber pressure plus injector and line losses, so tank mass grows quickly with performance.',
      requires: ['liquid-rocketry', 'combustion-chamber-design'], tags: ['pressure-fed', 'helium', 'regulator']
    },
    {
      id: 'regenerative-cooling', title: 'Regenerative Cooling', category: 'propulsion', icon: '❄️',
      description: 'Routing fuel through channels in the chamber and nozzle walls to absorb heat before injection, enabling long-duration burns. Channel geometry is driven by heat-flux analysis (Bartz), coolant pressure drop and boiling/coking limits.',
      requires: ['pressure-fed-systems', 'heat-transfer', 'cnc-machining'], tags: ['cooling', 'regen', 'heat-flux']
    },
    {
      id: 'pump-fed-concepts', title: 'Pump-Fed Engine Cycles', category: 'propulsion', icon: '⚙️',
      description: 'Turbopumps and gas-generator, expander and staged-combustion cycles (or electric pumps) that decouple chamber pressure from tank pressure. Necessary for lightweight tanks and high-performance orbital-class engines; pump cavitation (NPSH) and turbine temperatures are the key limits.',
      requires: ['regenerative-cooling', 'fea-analysis', 'cfd-analysis'], tags: ['turbopump', 'engine-cycle', 'gas-generator']
    },
    {
      id: 'thrust-vector-control', title: 'Thrust Vector Control', category: 'propulsion', icon: '🎯',
      description: 'Gimbaling the motor or nozzle with servos to point thrust and steer the vehicle without relying on fins. Demands actuator bandwidth well above the airframe\'s dynamics, a solid attitude estimate and static-fire validation; be aware that guidance hardware and software can fall under ITAR/EAR export controls.',
      requires: ['flight-computers', 'control-theory', 'test-stand'], tags: ['tvc', 'gimbal', 'active-control']
    },

    /* ------------------------------------------------------------------ Avionics */
    {
      id: 'electronics-basics', title: 'Electronics Fundamentals', category: 'avionics', icon: '🔌',
      description: 'Ohm\'s law, voltage dividers, transistors and MOSFETs, logic levels, battery chemistry (LiPo vs. 9 V) and reading datasheets. Every altimeter, igniter circuit and flight computer builds on these basics — use a multimeter to verify, never assume.',
      requires: [], tags: ['electronics', 'circuits', 'basics']
    },
    {
      id: 'commercial-altimeters', title: 'COTS Altimeters', category: 'avionics', icon: '📟',
      description: 'Configuring and wiring commercial altimeters such as the PerfectFlite StratoLoggerCF, Missile Works RRC3, Eggtimer Quantum/Quark, Featherweight Blue Raven or Altus Metrum EasyMini. Includes a sealed av-bay with correctly sized static ports, external arming switches, beep-code continuity checks and downloading flight data.',
      requires: ['electronics-basics', 'rocketry-fundamentals'], tags: ['altimeter', 'cots', 'barometric']
    },
    {
      id: 'pyro-channels', title: 'Pyro Channels & E-Match Firing', category: 'avionics', icon: '⚡',
      description: 'MOSFET-switched pyro outputs, continuity sensing and battery current budgets for firing e-matches reliably. Includes safe arming practice: switches accessible from outside, altimeters armed only on the pad, and nothing connected to charges on the workbench.',
      requires: ['electronics-basics', 'commercial-altimeters'], tags: ['pyro', 'mosfet', 'arming']
    },
    {
      id: 'rf-fundamentals', title: 'RF & Antenna Fundamentals', category: 'avionics', icon: '📡',
      description: 'Link budgets, antenna polarization and orientation, Fresnel zones, and band rules: license-free 900 MHz ISM vs. 70 cm amateur trackers that require an FCC Technician license. Determines whether you still hear your rocket at 30,000 ft and on the ground after landing.',
      requires: ['electronics-basics'], tags: ['rf', 'antenna', 'ham-radio']
    },
    {
      id: 'gps-tracking', title: 'GPS Tracking', category: 'avionics', icon: '🛰️',
      description: 'Flying a GPS tracker (e.g. Featherweight GPS, Eggtimer TX, Altus Metrum TeleGPS, BigRedBee) that downlinks position to a ground receiver or phone app. Turns hours of searching cornfields into a walk to the rocket — mount it away from carbon fiber and test range before flight day.',
      requires: ['rf-fundamentals', 'commercial-altimeters'], tags: ['gps', 'tracking', 'recovery']
    },
    {
      id: 'sensors-imu', title: 'Flight Sensors: IMU, Baro & Mag', category: 'avionics', icon: '🧭',
      description: 'Interfacing accelerometers, gyroscopes, barometers and magnetometers over I²C/SPI, with calibration, range selection (high-g accelerometers for boost) and sample-rate trade-offs. Barometers are fooled by transonic pressure effects and ejection gas, so fusion with an accelerometer matters.',
      requires: ['electronics-basics', 'embedded-programming'], tags: ['imu', 'barometer', 'sensors']
    },
    {
      id: 'electronics-pcb-design', title: 'PCB Design', category: 'avionics', icon: '🟩',
      description: 'Schematic capture and board layout in KiCad: power planes, decoupling, RF-aware routing, ESD and reverse-polarity protection, and vibration-tolerant component choices. Custom boards replace fragile breadboard and jumper-wire stacks.',
      requires: ['electronics-basics', 'soldering-harnessing'], tags: ['pcb', 'kicad', 'layout']
    },
    {
      id: 'flight-computers', title: 'Flight Computers', category: 'avionics', icon: '🧠',
      description: 'A scratch-built (SRAD — student researched and developed) flight computer combining sensors, logging, state estimation, a flight state machine and pyro control on custom hardware. The brain for staging, active control and telemetry; fly it alongside a COTS altimeter until it has earned trust.',
      requires: ['embedded-programming', 'sensors-imu', 'electronics-pcb-design'], tags: ['srad', 'avionics', 'microcontroller']
    },
    {
      id: 'telemetry-radio', title: 'Telemetry Radio', category: 'avionics', icon: '📻',
      description: 'Live downlink of altitude, velocity, GPS and system health using LoRa or FSK radios and a ground-station display. Real-time data means failures are understood even if the hardware is never recovered.',
      requires: ['rf-fundamentals', 'embedded-programming', 'gps-tracking'], tags: ['telemetry', 'lora', 'downlink']
    },
    {
      id: 'redundant-avionics', title: 'Redundant Avionics', category: 'avionics', icon: '♊',
      description: 'Two fully independent altimeters, batteries, switches and e-matches/charges for every recovery event — required for NAR and Tripoli L3 flights and at most competitions. Offset the backup (e.g. apogee +1 s, main 100 ft lower) so charges don\'t fire simultaneously, and ensure no single failure can cost you the rocket.',
      requires: ['pyro-channels', 'commercial-altimeters', 'electronics-pcb-design'], tags: ['redundancy', 'reliability', 'l3']
    },

    /* ------------------------------------------------------------------ Software */
    {
      id: 'programming-basics', title: 'Programming Fundamentals', category: 'software', icon: '⌨️',
      description: 'Python (NumPy, pandas, Matplotlib) for analysis and scripting, C/C++ for microcontrollers, plus version control with Git. The common thread through simulation, data analysis and flight software.',
      requires: [], tags: ['python', 'c++', 'git']
    },
    {
      id: 'cad-design', title: 'CAD Design', category: 'software', icon: '📏',
      description: 'Parametric 3D modeling, assemblies and drawings with tolerances in tools like Fusion 360, Onshape or SolidWorks. Every printed, machined or laid-up part starts as a well-constrained model — and an assembly catches fit problems before the build does.',
      requires: ['engineering-math'], tags: ['cad', 'fusion360', 'onshape']
    },
    {
      id: 'openrocket-simulation', title: 'OpenRocket Simulation', category: 'software', icon: '🖥️',
      description: 'Modeling rockets in OpenRocket (or RockSim) to predict stability, apogee, rail-exit velocity (aim for ≥ 50 ft/s), optimal delay and descent rates. Override component masses with measured values; the sim is the required sanity check before every high-power flight.',
      requires: ['stability-cp-cg', 'programming-basics'], tags: ['openrocket', 'simulation', 'apogee']
    },
    {
      id: 'flight-data-analysis', title: 'Flight Data Analysis', category: 'software', icon: '📈',
      description: 'Plotting and interpreting altimeter and IMU logs: identifying burnout, apogee, deployment events and descent rates, and back-calculating Cd. Closing the loop between prediction and reality.',
      requires: ['programming-basics', 'commercial-altimeters'], tags: ['data', 'analysis', 'python']
    },
    {
      id: 'trajectory-simulation', title: 'Trajectory Simulation (RocketPy)', category: 'software', icon: '🌍',
      description: '6-DOF trajectory simulation with RocketPy or custom code using forecast or sounding atmospheric/wind profiles, custom drag curves and parachute dynamics. Goes beyond OpenRocket for high-altitude, multi-stage and active-control vehicles.',
      requires: ['openrocket-simulation', 'programming-basics', 'physics-mechanics'], tags: ['rocketpy', '6dof', 'trajectory']
    },
    {
      id: 'monte-carlo-dispersion', title: 'Monte Carlo Dispersion Analysis', category: 'software', icon: '🎲',
      description: 'Running thousands of simulations with randomized wind, thrust, mass, Cd, launch angle and deployment failures to map landing ellipses and apogee spread. Expected by ranges and competitions for high-altitude waivers and range-safety sign-off.',
      requires: ['trajectory-simulation', 'flight-data-analysis'], tags: ['monte-carlo', 'dispersion', 'range-safety']
    },
    {
      id: 'embedded-programming', title: 'Embedded Programming', category: 'software', icon: '🔧',
      description: 'Writing firmware for microcontrollers (Arduino, STM32, ESP32, Teensy, RP2040): interrupts, timers, DMA, I²C/SPI/UART and fixed-rate loops. Flight software must be deterministic, log to flash safely and never hang — use watchdogs.',
      requires: ['programming-basics', 'electronics-basics'], tags: ['firmware', 'microcontroller', 'rtos']
    },
    {
      id: 'kalman-filtering', title: 'Kalman Filtering & State Estimation', category: 'software', icon: '🔮',
      description: 'Fusing noisy barometer and accelerometer (and gyro/GPS) data into a best estimate of altitude, velocity and attitude, with tuned process and measurement noise. The backbone of reliable apogee detection, airbrakes and guidance.',
      requires: ['sensors-imu', 'engineering-math', 'flight-data-analysis'], tags: ['kalman', 'sensor-fusion', 'estimation']
    },
    {
      id: 'cfd-analysis', title: 'CFD Analysis', category: 'software', icon: '🌪️',
      description: 'Computational fluid dynamics in OpenFOAM, ANSYS Fluent or SimScale to resolve drag, shock structure and pressure distributions. Validates hand estimates for supersonic airframes and nozzles — but only after mesh-convergence checks and comparison to known data.',
      requires: ['fluid-mechanics', 'cad-design', 'drag-estimation'], tags: ['cfd', 'openfoam', 'simulation']
    },
    {
      id: 'fea-analysis', title: 'FEA Analysis', category: 'software', icon: '🕸️',
      description: 'Finite element analysis of stresses, deflections, buckling and thermal loads in bulkheads, fin cans, motor cases and tanks. Includes meshing, realistic boundary conditions and always sanity-checking against hand calculations.',
      requires: ['cad-design', 'materials-science'], tags: ['fea', 'stress', 'simulation']
    },
    {
      id: 'hardware-in-the-loop', title: 'Hardware-in-the-Loop Testing', category: 'software', icon: '🔁',
      description: 'Feeding simulated sensor data from a trajectory model into the real flight computer to exercise its software end-to-end, including fault cases. Finds state-machine bugs on the bench instead of in the sky.',
      requires: ['flight-computers', 'trajectory-simulation'], tags: ['hil', 'verification', 'flight-software']
    },

    /* ------------------------------------------------------------------ Recovery */
    {
      id: 'recovery-basics', title: 'Recovery Basics', category: 'recovery', icon: '🪂',
      description: 'Motor-ejection deployment: the motor\'s delay grain burns after burnout, then a black-powder charge pushes out the nose cone and parachute or streamer, protected by wadding or a Nomex blanket. Picking (or drilling) the right delay from simulation is the key skill — early or late deployment can zipper the airframe.',
      requires: ['rocketry-fundamentals'], tags: ['parachute', 'streamer', 'ejection']
    },
    {
      id: 'parachute-sizing', title: 'Parachute Sizing & Descent Rates', category: 'recovery', icon: '☂️',
      description: 'Sizing canopies from mass, Cd and target descent rate (~15–20 ft/s under main, ~50–100 ft/s under drogue), then estimating opening shock and wind drift. Packing technique and deployment bags matter as much as size.',
      requires: ['recovery-basics', 'physics-mechanics'], tags: ['parachute', 'descent-rate', 'drift']
    },
    {
      id: 'shock-cords-harness', title: 'Shock Cords & Recovery Hardware', category: 'recovery', icon: '🪢',
      description: 'Tubular Kevlar and nylon harnesses (typically 3–5× airframe length), forged eye bolts or U-bolts, quick links, swivels and Nomex protectors sized for ejection and opening loads. Prevents zippering, burned cords and separated sections falling ballistic.',
      requires: ['recovery-basics'], tags: ['kevlar', 'shock-cord', 'nomex']
    },
    {
      id: 'ejection-charges', title: 'Ejection Charge Sizing', category: 'recovery', icon: '💥',
      description: 'Sizing black-powder (FFFFg/FFFg) charges from compartment volume and a target pressure (often ~10–15 psi), using nylon shear pins to prevent drag separation or premature separation. Contained, well-sealed charges and a small backup increase are standard; never fly a size you haven\'t ground-tested.',
      requires: ['recovery-basics', 'pyro-channels'], tags: ['black-powder', 'shear-pins', 'separation']
    },
    {
      id: 'ejection-ground-testing', title: 'Ejection Charge Ground Testing', category: 'testing', icon: '🧨',
      description: 'Ground-testing every ejection charge in the fully packed, flight-configured rocket, fired remotely from a safe distance, to prove both separation and complete parachute extraction. Start small and step up; a test that barely pops the nose cone is a fail.',
      requires: ['ejection-charges', 'launch-ops-safety'], tags: ['ground-test', 'black-powder', 'recovery']
    },
    {
      id: 'dual-deploy-recovery', title: 'Dual-Deploy Recovery', category: 'recovery', icon: '🎏',
      description: 'A small drogue (or streamer) at apogee and the main parachute at low altitude (typically 500–1000 ft AGL), both fired by altimeters, often with motor ejection as backup. Keeps high flights from drifting miles downrange.',
      requires: ['ejection-ground-testing', 'parachute-sizing', 'shock-cords-harness'], tags: ['dual-deploy', 'drogue', 'main']
    },

    /* ------------------------------------------------------------------ Manufacturing */
    {
      id: 'shop-fundamentals', title: 'Shop Fundamentals', category: 'manufacturing', icon: '🪚',
      description: 'Shop safety and PPE (especially respirators for fiberglass/carbon dust), measuring and marking, drilling, sanding and proper use of hand and power tools. The craftsmanship baseline for building anything that flies.',
      requires: [], tags: ['shop', 'safety', 'hand-tools']
    },
    {
      id: '3d-printing', title: '3D Printing', category: 'manufacturing', icon: '🖨️',
      description: 'FDM and resin printing of nose cones, fin jigs, avionics sleds and fixtures in PLA, PETG, ABS/ASA, nylon or CF-nylon. Fast iteration from CAD to hardware — but most filaments soften with heat and are weak between layers, so keep prints out of motor-adjacent and primary load paths.',
      requires: ['cad-design', 'shop-fundamentals'], tags: ['3d-printing', 'fdm', 'prototyping']
    },
    {
      id: 'manual-machining', title: 'Manual Lathe & Mill', category: 'manufacturing', icon: '🔩',
      description: 'Turning, facing, boring, threading and milling aluminum, steel and graphite on manual machines. Needed for bulkheads, motor closures, O-ring grooves and nozzles.',
      requires: ['shop-fundamentals', 'materials-science'], tags: ['lathe', 'mill', 'machining']
    },
    {
      id: 'cnc-machining', title: 'CNC Machining', category: 'manufacturing', icon: '🏭',
      description: 'CAM toolpaths, work-holding, feeds and speeds and GD&T/tolerancing for CNC mills and lathes. Produces precise, repeatable parts like tank end caps, injectors and gimbal mounts.',
      requires: ['manual-machining', 'cad-design'], tags: ['cnc', 'cam', 'tolerancing']
    },
    {
      id: 'composite-layup', title: 'Composite Layup', category: 'manufacturing', icon: '🧶',
      description: 'Wet layup, vacuum bagging, prepreg and mold making for fiberglass and carbon parts. Includes resin selection, fiber-volume fraction, cure and post-cure schedules and surface finishing.',
      requires: ['materials-science', 'shop-fundamentals'], tags: ['layup', 'vacuum-bagging', 'carbon']
    },
    {
      id: 'soldering-harnessing', title: 'Soldering & Wire Harnesses', category: 'manufacturing', icon: '🪛',
      description: 'Through-hole and SMD soldering, crimped connectors, strain relief, zip-tied batteries and vibration-proof harness routing. Bad solder joints and loose battery connections have downed more rockets than bad code.',
      requires: ['electronics-basics', 'shop-fundamentals'], tags: ['soldering', 'harness', 'crimping']
    },

    /* ------------------------------------------------------------------ Testing & Ground Systems */
    {
      id: 'launch-ops-safety', title: 'Launch Ops & Safety', category: 'testing', icon: '🦺',
      description: 'The NAR Model and High Power safety codes and the Tripoli Unified Safety Code: minimum standoff distances by motor class, launch-angle and wind limits, RSO inspection and LCO procedures. The non-negotiable discipline that keeps everyone safe and launch sites open.',
      requires: ['rocketry-fundamentals'], tags: ['safety', 'rso', 'checklists']
    },
    {
      id: 'launch-site-ops', title: 'Launch Day Ops & Checklists', category: 'testing', icon: '📋',
      description: 'Running a flight day: written prep and arming checklists, the flight card and RSO check-in, pad assignment, arming electronics only at the pad, and walking recovery with a tracker. Includes weather go/no-go and a field box of spares — most failures are missed checklist items, not design flaws.',
      requires: ['launch-ops-safety'], tags: ['checklists', 'flight-card', 'field-ops']
    },
    {
      id: 'faa-waivers-airspace', title: 'FAA Waivers & Airspace', category: 'testing', icon: '✈️',
      description: 'FAA 14 CFR Part 101: Class 1 model rockets, Class 2 high-power (up to 40,960 N·s total impulse) and Class 3 advanced high-power. Class 2 flights need a Certificate of Waiver or Authorization (application on Form 7711-2 at least 45 days ahead) plus ATC notification 24–72 h before; clubs hold standing waivers with altitude ceilings and windows you must fly within.',
      requires: ['launch-ops-safety'], tags: ['faa', 'part-101', 'waiver']
    },
    {
      id: 'launch-control-systems', title: 'Launch Control Systems', category: 'testing', icon: '🔴',
      description: 'Remote wired or wireless launch controllers with removable safety keys, continuity checks and pad relay boxes that deliver high current to igniters over long wire runs. Safe, positive control of ignition at high-power standoff distances.',
      requires: ['electronics-basics', 'launch-ops-safety'], tags: ['launch-controller', 'relay', 'ignition']
    },
    {
      id: 'rail-buttons-launch-rails', title: 'Rail Buttons & Launch Rails', category: 'testing', icon: '🛤️',
      description: 'Choosing 1010 or 1515 rail buttons (or launch lugs on rods), mounting them into solid backing such as the motor mount or a centering ring, and aligning them straight. Rail length sets rail-exit velocity (≥ 50 ft/s, more in wind); binding, a loose button or a short rail are classic sources of unstable departures.',
      requires: ['airframe-construction', 'launch-ops-safety'], tags: ['rail-buttons', 'launch-rail', 'pad']
    },
    {
      id: 'data-acquisition', title: 'Data Acquisition (DAQ)', category: 'testing', icon: '📶',
      description: 'Load cells, pressure transducers, thermocouples and high-rate ADCs feeding a logging system. Pick sample rates fast enough for ignition transients (the common HX711 tops out at 80 Hz) and calibrate against known weights and pressures.',
      requires: ['electronics-basics', 'embedded-programming'], tags: ['daq', 'load-cell', 'transducers']
    },
    {
      id: 'test-stand', title: 'Test Stand', category: 'testing', icon: '🏗️',
      description: 'A rigid, anchored thrust structure with load-cell mounting, blast shielding and remote ignition for static fires, designed well beyond the motor\'s peak thrust. Orient the motor nozzle-up or with its axis never pointing at people, and keep spectators behind barriers at standoff distance.',
      requires: ['manual-machining', 'launch-ops-safety', 'launch-control-systems'], tags: ['test-stand', 'thrust', 'infrastructure']
    },
    {
      id: 'static-fire-testing', title: 'Static Fire Testing', category: 'testing', icon: '🔥',
      description: 'Firing motors and engines on a test stand to measure thrust curves, chamber pressure, total impulse, Isp and c* efficiency. Validates designs and simulations — and produces .eng thrust files for OpenRocket — before committing to flight.',
      requires: ['test-stand', 'data-acquisition', 'solid-motor-fundamentals'], tags: ['static-fire', 'thrust-curve', 'validation']
    },
    {
      id: 'hydrostatic-proof-testing', title: 'Hydrostatic Proof Testing', category: 'testing', icon: '🫗',
      description: 'Pressurizing cases and tanks with water to typically 1.5× maximum expected operating pressure, behind a barrier, holding and checking for leaks or permanent deformation. Water stores little energy compared with gas, so failures are safe instead of explosive — never proof-test pneumatically.',
      requires: ['pressure-vessel-design', 'launch-ops-safety'], tags: ['proof-test', 'hydrostatic', 'pressure']
    },
    {
      id: 'ground-support-equipment', title: 'Ground Support Equipment (GSE)', category: 'testing', icon: '⛽',
      description: 'Remote fill, vent, dump and pressurization panels, quick disconnects and umbilicals for hybrid and liquid vehicles, with sensors on every line. Lets the crew load propellants and safe the vehicle without anyone near the pad.',
      requires: ['fluid-systems', 'launch-control-systems', 'data-acquisition'], tags: ['gse', 'fill', 'umbilical']
    },
    {
      id: 'cold-flow-testing', title: 'Cold Flow Testing', category: 'testing', icon: '🧊',
      description: 'Flowing water or inert fluids through tanks, valves and injectors to measure discharge coefficients, pressure drops, valve timing and spray patterns before any hot fire. Cheap, safe tests that catch most plumbing mistakes.',
      requires: ['injector-design', 'ground-support-equipment', 'hydrostatic-proof-testing'], tags: ['cold-flow', 'cd', 'injector']
    },
    {
      id: 'liquid-hot-fire', title: 'Liquid Engine Hot-Fire Campaign', category: 'testing', icon: '☄️',
      description: 'A progressive series of short-to-full-duration hot fires of a liquid engine with automated sequencing, redlines and abort logic. Proves the engine, feed system and GSE together and builds the data needed to trust a flight.',
      requires: ['liquid-rocketry', 'cold-flow-testing', 'static-fire-testing', 'igniters'], tags: ['hot-fire', 'liquid', 'sequencing']
    },
    {
      id: 'post-flight-analysis', title: 'Post-Flight Analysis & Anomaly Review', category: 'testing', icon: '🔎',
      description: 'After every flight: inspect the hardware, compare altimeter data against the simulation, re-tune the sim (mass, Cd) and write up what happened. For anomalies, find the root cause with a fault tree and record corrective actions — this engineering log is what makes each flight better than the last.',
      requires: ['flight-data-analysis', 'openrocket-simulation'], tags: ['post-flight', 'root-cause', 'documentation']
    },

    /* ------------------------------------------------------------------ Vehicles & Milestones */
    {
      id: 'model-rocketry', title: 'Model Rocketry', category: 'vehicles', icon: '🎈',
      description: 'Building and flying low-power kit rockets on A–G motors (≤ 160 N·s, under 1,500 g) under the NAR Model Rocket Safety Code. Where build skills, launch habits and recovery basics are learned cheaply.',
      requires: ['rocketry-fundamentals', 'launch-ops-safety', 'recovery-basics'], tags: ['model-rocket', 'estes', 'low-power']
    },
    {
      id: 'l1-rocketry', title: 'L1 Rocketry', category: 'vehicles', icon: '🥉',
      description: 'NAR or Tripoli Level 1 high-power certification (age 18+, or NAR Junior HPR at 14–17): build a rocket, fly it on a single H or I motor and recover it undamaged in front of a certifying member. The entry ticket to high-power rocketry and H/I motor purchases.',
      requires: ['model-rocketry', 'motor-retention', 'rail-buttons-launch-rails', 'launch-site-ops'], tags: ['certification', 'high-power', 'tripoli']
    },
    {
      id: 'l2-rocketry', title: 'L2 Rocketry', category: 'vehicles', icon: '🥈',
      description: 'Level 2 certification: pass the written exam (safety codes, Part 101, motors, recovery and stability) and fly and recover a rocket on a J, K or L motor (640–5,120 N·s). Opens J–L motors and, with Tripoli, research (EX) motors.',
      requires: ['l1-rocketry', 'openrocket-simulation'], tags: ['certification', 'j-motor', 'tripoli']
    },
    {
      id: 'l3-rocketry', title: 'L3 Rocketry', category: 'vehicles', icon: '🥇',
      description: 'Level 3 certification on an M, N or O motor (5,120–40,960 N·s): a design package reviewed by your Tripoli TAP members or NAR L3CC advisors before and during the build, with documentation and inspections. Redundant electronic deployment is mandatory.',
      requires: ['l2-rocketry', 'dual-deploy-recovery', 'redundant-avionics', 'post-flight-analysis'], tags: ['certification', 'm-motor', 'l3cc']
    },
    {
      id: 'apogee-10k', title: '10k ft Apogee', category: 'vehicles', icon: '🏔️',
      description: 'Reaching 10,000 ft AGL, the classic Spaceport America Cup/IREC target altitude. Requires a waiver ceiling to match, dual deploy and GPS tracking to recover reliably.',
      requires: ['l2-rocketry', 'dual-deploy-recovery', 'gps-tracking', 'faa-waivers-airspace'], tags: ['milestone', 'altitude', 'sa-cup']
    },
    {
      id: 'supersonic-flight', title: 'Supersonic Flight', category: 'vehicles', icon: '💫',
      description: 'Breaking Mach 1 with a vehicle that stays stable through the transonic region and keeps its fins attached. Demands careful CP-shift and flutter analysis, and smart altimeter settings (Mach lockout or accelerometer-based apogee) so baro spikes don\'t fire charges early.',
      requires: ['l2-rocketry', 'transonic-aerodynamics', 'fin-flutter-analysis'], tags: ['milestone', 'mach-1', 'supersonic']
    },
    {
      id: 'two-stage-rocketry', title: 'Two-Stage Rocketry', category: 'vehicles', icon: '🚀',
      description: 'A booster and sustainer separating in flight, with the sustainer motor air-started by a timer or altimeter after separation. Doubles the engineering: two recoveries, staging timing, tilt checks and separation dynamics.',
      requires: ['l2-rocketry', 'interstages'], tags: ['staging', 'booster', 'sustainer']
    },
    {
      id: 'mature-two-stage-rocketry', title: 'Mature Two-Stage Rocketry', category: 'vehicles', icon: '🛰️',
      description: 'Repeatable two-stage flights where a flight computer makes the staging decision (tilt, velocity and altitude lockouts) and both stages recover reliably. The stepping stone to extreme-altitude vehicles.',
      requires: ['two-stage-rocketry', 'flight-computers'], tags: ['staging', 'reliability', 'srad']
    },
    {
      id: 'apogee-30k', title: '30k ft Apogee', category: 'vehicles', icon: '🌄',
      description: 'Reaching 30,000 ft AGL, around airliner cruise altitude: needs a high-ceiling waiver at a site like Black Rock or Spaceport America, dispersion analysis and live telemetry. Black-powder charges need care in thin, cold air at apogee.',
      requires: ['l3-rocketry', 'supersonic-flight', 'telemetry-radio', 'monte-carlo-dispersion'], tags: ['milestone', 'altitude', 'faa-waiver']
    },
    {
      id: 'guided-rocket', title: 'Actively Guided Rocket', category: 'vehicles', icon: '🧭',
      description: 'A rocket that holds attitude or follows a commanded trajectory using TVC, with flight software verified through hardware-in-the-loop testing. Check range rules first — many launches restrict actively guided vehicles.',
      requires: ['thrust-vector-control', 'hardware-in-the-loop', 'kalman-filtering'], tags: ['guidance', 'tvc', 'active-control']
    },
    {
      id: 'liquid-rocket-flight', title: 'Liquid Rocket Flight', category: 'vehicles', icon: '🌠',
      description: 'Launching a liquid-bipropellant vehicle after a qualified hot-fire campaign, with remote propellant loading and a flight computer commanding the main valves. Few amateur groups ever reach this milestone.',
      requires: ['liquid-hot-fire', 'flight-computers', 'ground-support-equipment'], tags: ['liquid', 'milestone', 'bipropellant']
    },
    {
      id: 'spaceshot', title: 'Spaceshot (Kármán Line)', category: 'vehicles', icon: '🌌',
      description: 'Crossing the 100 km (~328,000 ft) Kármán line, first done by amateurs with the CSXT GoFast rocket in 2004 and by students with USC RPL\'s Traveler IV in 2019. Requires mastery of staging, aero heating, high-altitude recovery and Class 3 FAA coordination.',
      requires: ['mature-two-stage-rocketry', 'apogee-30k', 'thermal-protection', 'redundant-avionics'], tags: ['milestone', 'karman-line', 'space']
    }
  ];
})(window.PSP);
