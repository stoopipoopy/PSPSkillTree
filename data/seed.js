/* Petro Space Program — seed tech tree (amateur / high-power rocketry & aerospace engineering).
 * Node-like objects: id, title, category, icon, description, requires, tags.
 * The store fills in status / unlockedAt / pos / custom / log defaults. See SPEC.md. */
(function (PSP) {
  'use strict';

  PSP.SEED = [
    /* ------------------------------------------------------------------ Foundations */
    {
      id: 'rocketry-fundamentals', title: 'Rocketry Fundamentals', category: 'foundations', icon: '🚀',
      description: 'Newton\'s third law, thrust, impulse, specific impulse and the rocket equation. Understanding how mass ratio and exhaust velocity set achievable delta-v is the basis for every later design decision.',
      requires: [], tags: ['basics', 'rocket-equation', 'impulse']
    },
    {
      id: 'engineering-math', title: 'Engineering Mathematics', category: 'foundations', icon: '📐',
      description: 'Calculus, differential equations, linear algebra and basic statistics. These are the tools behind trajectory integration, structural analysis, control design and making sense of noisy flight data.',
      requires: [], tags: ['math', 'calculus', 'linear-algebra']
    },
    {
      id: 'physics-mechanics', title: 'Newtonian Mechanics & Dynamics', category: 'foundations', icon: '🍎',
      description: 'Free-body diagrams, rigid-body rotation, moments of inertia and equations of motion. Needed to reason about stability, staging loads, recovery shock and anything that spins or tumbles.',
      requires: ['engineering-math'], tags: ['physics', 'dynamics', 'statics']
    },
    {
      id: 'thermodynamics', title: 'Thermodynamics', category: 'foundations', icon: '🌡️',
      description: 'Energy conservation, ideal-gas behavior, enthalpy and isentropic processes. Combustion temperature, chamber pressure and nozzle expansion all follow from these relations.',
      requires: ['physics-mechanics'], tags: ['thermo', 'ideal-gas', 'energy']
    },
    {
      id: 'fluid-mechanics', title: 'Fluid Mechanics', category: 'foundations', icon: '💧',
      description: 'Bernoulli, viscosity, boundary layers, pipe flow and pressure losses. The foundation for aerodynamic drag, plumbing design and injector sizing.',
      requires: ['thermodynamics'], tags: ['fluids', 'bernoulli', 'boundary-layer']
    },
    {
      id: 'compressible-flow', title: 'Compressible Flow & Gas Dynamics', category: 'foundations', icon: '💨',
      description: 'Mach number, choked flow, area–Mach relations, normal and oblique shocks. Governs both converging–diverging nozzle performance and supersonic flight of the airframe.',
      requires: ['fluid-mechanics'], tags: ['gas-dynamics', 'shocks', 'mach']
    },
    {
      id: 'heat-transfer', title: 'Heat Transfer', category: 'foundations', icon: '♨️',
      description: 'Conduction, convection and radiation, including the Bartz correlation for rocket-chamber convective heating. Essential for nozzle erosion, cooled engines and aerodynamic heating at high Mach.',
      requires: ['thermodynamics', 'fluid-mechanics'], tags: ['thermal', 'convection', 'bartz']
    },
    {
      id: 'materials-science', title: 'Materials Science', category: 'foundations', icon: '🔬',
      description: 'Stress–strain behavior, yield vs. ultimate strength, fatigue, temperature effects and material selection for aluminum, steel, phenolics and fiber composites. Knowing why things fail is how you design them not to.',
      requires: ['physics-mechanics'], tags: ['materials', 'strength', 'fatigue']
    },
    {
      id: 'control-theory', title: 'Control Theory', category: 'foundations', icon: '🎛️',
      description: 'Feedback loops, PID tuning, transfer functions, state-space models and stability margins. Required before any actuator is allowed to steer, brake or throttle a rocket.',
      requires: ['engineering-math', 'physics-mechanics'], tags: ['controls', 'pid', 'state-space']
    },

    /* ------------------------------------------------------------------ Aerodynamics */
    {
      id: 'stability-cp-cg', title: 'Stability: CP, CG & Static Margin', category: 'aerodynamics', icon: '⚖️',
      description: 'A rocket is statically stable when its center of pressure sits behind its center of gravity, typically by 1–2 body calibers. Barrowman equations let you estimate CP by hand.',
      requires: ['rocketry-fundamentals', 'physics-mechanics'], tags: ['stability', 'barrowman', 'calibers']
    },
    {
      id: 'fin-design', title: 'Fin Design & Planform', category: 'aerodynamics', icon: '🦈',
      description: 'Choosing fin count, planform, sweep, thickness and airfoil profile to balance stability, drag and weathercocking. Clipped-delta and trapezoidal fins dominate high-power designs.',
      requires: ['stability-cp-cg'], tags: ['fins', 'planform', 'airfoil']
    },
    {
      id: 'drag-estimation', title: 'Drag Estimation', category: 'aerodynamics', icon: '📉',
      description: 'Breaking total drag into skin friction, pressure, base and interference drag to estimate Cd versus Mach. Accurate drag numbers are the single biggest factor in predicting apogee.',
      requires: ['stability-cp-cg', 'fluid-mechanics'], tags: ['drag', 'cd', 'apogee']
    },
    {
      id: 'transonic-aerodynamics', title: 'Transonic & Supersonic Aerodynamics', category: 'aerodynamics', icon: '🌊',
      description: 'Drag divergence near Mach 1, shock formation, CP shift at supersonic speeds and wave drag. Rockets crossing the sound barrier must remain stable as their aerodynamic center moves.',
      requires: ['compressible-flow', 'drag-estimation'], tags: ['supersonic', 'transonic', 'wave-drag']
    },
    {
      id: 'fin-flutter-analysis', title: 'Fin Flutter Analysis', category: 'aerodynamics', icon: '〰️',
      description: 'Aeroelastic flutter can shred fins at high dynamic pressure. Using the NACA TN-4197 flutter-boundary method to compare predicted flutter velocity against max flight speed with a healthy margin.',
      requires: ['fin-design', 'transonic-aerodynamics', 'materials-science'], tags: ['flutter', 'aeroelasticity', 'fins']
    },
    {
      id: 'airbrakes', title: 'Active Airbrakes', category: 'aerodynamics', icon: '🪭',
      description: 'Deployable drag surfaces commanded by the flight computer to bleed energy and hit a target apogee. Requires a real-time apogee predictor fed by a filtered altitude and velocity estimate.',
      requires: ['flight-computers', 'kalman-filtering', 'drag-estimation'], tags: ['active-control', 'apogee-targeting', 'drag']
    },

    /* ------------------------------------------------------------------ Structures */
    {
      id: 'airframe-construction', title: 'Airframe Construction', category: 'structures', icon: '🧻',
      description: 'Building body tubes, centering rings and fin attachments from cardboard, phenolic and plywood. Good glue joints and alignment are what make a rocket fly straight.',
      requires: ['rocketry-fundamentals'], tags: ['airframe', 'build', 'epoxy']
    },
    {
      id: 'fin-can-construction', title: 'Fin Can & Through-the-Wall Fins', category: 'structures', icon: '🧩',
      description: 'Through-the-wall fin tabs bonded to the motor mount with internal and external fillets, plus jigs to hold precise alignment. The standard for fins that survive high-power boost and landing.',
      requires: ['fin-design', 'airframe-construction'], tags: ['fins', 'fillets', 'ttw']
    },
    {
      id: 'composite-airframes', title: 'Composite Airframes', category: 'structures', icon: '🧵',
      description: 'Fiberglass and carbon-fiber body tubes, fins and nose cones that survive high Mach and hard landings. Includes tip-to-tip fin reinforcement and choosing laminate schedules.',
      requires: ['materials-science', 'composite-layup', 'fin-can-construction'], tags: ['carbon-fiber', 'fiberglass', 'airframe']
    },
    {
      id: 'interstages', title: 'Interstages', category: 'structures', icon: '🔗',
      description: 'The structural coupling between stages, including separation joints, booster drag-separation or pyrotechnic/mechanical separation, and passthroughs for wiring. Must hold under boost yet release cleanly.',
      requires: ['composite-airframes', 'cad-design'], tags: ['staging', 'separation', 'coupling']
    },
    {
      id: 'pressure-vessel-design', title: 'Pressure Vessel Design', category: 'structures', icon: '🛢️',
      description: 'Hoop and longitudinal stress, bulkhead and closure design, bolt shear and tear-out, and design factors of safety (typically ≥1.5 burst for flight, higher for ground). Applies to motor cases and propellant tanks alike.',
      requires: ['materials-science', 'engineering-math'], tags: ['pressure', 'hoop-stress', 'safety-factor']
    },
    {
      id: 'custom-high-pressure-tanks', title: 'Custom High-Pressure Tanks', category: 'structures', icon: '🧯',
      description: 'Designing, machining and qualifying flight-weight propellant and pressurant tanks rated for hundreds to thousands of psi. Every tank is hydrostatically proof-tested before it ever sees a cryogen or oxidizer.',
      requires: ['pressure-vessel-design', 'cnc-machining', 'hydrostatic-proof-testing'], tags: ['tanks', 'pressure', 'liquid']
    },
    {
      id: 'thermal-protection', title: 'Thermal Protection & Ablatives', category: 'structures', icon: '🛡️',
      description: 'Protecting nose tips, fin leading edges and airframes from aerodynamic heating at Mach 3+ with ablative coatings, high-temperature resins and insulation. Critical for spaceshot-class vehicles.',
      requires: ['heat-transfer', 'composite-airframes', 'transonic-aerodynamics'], tags: ['tps', 'ablative', 'aero-heating']
    },

    /* ------------------------------------------------------------------ Propulsion */
    {
      id: 'solid-motor-fundamentals', title: 'Solid Motor Fundamentals', category: 'propulsion', icon: '🔥',
      description: 'Motor classification (A–O letter impulse classes), thrust curves, delay elements and APCP/black-powder chemistry at a conceptual level. Lets you pick the right commercial motor for a flight.',
      requires: ['rocketry-fundamentals'], tags: ['solid', 'motors', 'impulse-class']
    },
    {
      id: 'propellant-chemistry', title: 'Propellant Chemistry', category: 'propulsion', icon: '⚗️',
      description: 'Oxidizer/fuel ratios, APCP formulations, burn-rate laws (r = a·Pⁿ), and liquid/hybrid propellant pairs such as LOX/ethanol and N₂O/HTPB. Includes safe handling and storage of energetic materials.',
      requires: ['thermodynamics', 'solid-motor-fundamentals'], tags: ['chemistry', 'apcp', 'oxidizer']
    },
    {
      id: 'grain-geometry', title: 'Grain Geometry & Burnback', category: 'propulsion', icon: '🍩',
      description: 'BATES, finocyl, moonburner and C-slot grain designs and how their burning surface area evolves. Grain geometry shapes the thrust curve and controls Kn and peak chamber pressure.',
      requires: ['solid-motor-fundamentals', 'engineering-math'], tags: ['grain', 'bates', 'kn']
    },
    {
      id: 'nozzle-design', title: 'Nozzle Design (de Laval)', category: 'propulsion', icon: '⏳',
      description: 'Sizing throat and exit areas for chamber pressure and ambient conditions, choosing expansion ratio and divergence angle, and selecting graphite or phenolic materials that resist erosion.',
      requires: ['compressible-flow', 'solid-motor-fundamentals'], tags: ['nozzle', 'expansion-ratio', 'throat']
    },
    {
      id: 'research-solid-motors', title: 'Research Solid Motors', category: 'propulsion', icon: '🧪',
      description: 'Mixing, casting and curing your own APCP motors under a Tripoli Research program (L2+ required). Covers formulation, case/nozzle design and the static-test discipline needed before flight.',
      requires: ['propellant-chemistry', 'grain-geometry', 'nozzle-design'], tags: ['tripoli-research', 'apcp', 'experimental']
    },
    {
      id: 'igniters', title: 'Igniters & Ignition Systems', category: 'propulsion', icon: '🎇',
      description: 'E-matches, pyrogen-dipped igniters and head-end vs. nozzle-end ignition. Reliable, safe ignition is the root of every launch and every static fire.',
      requires: ['solid-motor-fundamentals', 'electronics-basics'], tags: ['ignition', 'e-match', 'pyrogen']
    },
    {
      id: 'fluid-systems', title: 'Fluid Systems & Plumbing', category: 'propulsion', icon: '🚰',
      description: 'Valves, regulators, check valves, burst disks, AN/JIC fittings, P&ID diagrams and line sizing. The plumbing that moves pressurant and propellant safely is the backbone of hybrid and liquid engines.',
      requires: ['fluid-mechanics', 'shop-fundamentals'], tags: ['plumbing', 'p&id', 'valves']
    },
    {
      id: 'hybrid-motors', title: 'Hybrid Rocket Motors', category: 'propulsion', icon: '🌗',
      description: 'A liquid or gaseous oxidizer (typically nitrous oxide) flowing through a solid fuel grain such as HTPB, paraffin or ABS. Throttleable and safer to store than solids, with regression-rate physics all their own.',
      requires: ['nozzle-design', 'fluid-systems', 'propellant-chemistry'], tags: ['hybrid', 'nitrous', 'paraffin']
    },
    {
      id: 'injector-design', title: 'Injector Design', category: 'propulsion', icon: '🚿',
      description: 'Impinging-doublet, pintle, coaxial-swirl and showerhead injectors sized for mass flow, pressure drop (≈15–25% of Pc) and atomization. The injector largely determines combustion efficiency and stability.',
      requires: ['fluid-systems', 'fluid-mechanics'], tags: ['injector', 'atomization', 'pintle']
    },
    {
      id: 'combustion-chamber-design', title: 'Combustion Chamber Design', category: 'propulsion', icon: '🫙',
      description: 'Sizing chamber volume using characteristic length (L*), contraction ratio and wall thickness from thermochemistry results. Balances complete combustion against weight and heat load.',
      requires: ['nozzle-design', 'injector-design', 'propellant-chemistry'], tags: ['chamber', 'l-star', 'liquid']
    },
    {
      id: 'liquid-rocketry', title: 'Liquid Rocketry', category: 'propulsion', icon: '💧',
      description: 'Bringing tanks, plumbing and an engine together into a bipropellant system (e.g. LOX/ethanol or N₂O/IPA). The leap from solids to liquids in complexity, capability and safety discipline.',
      requires: ['custom-high-pressure-tanks', 'fluid-systems'], tags: ['liquid', 'bipropellant', 'engine']
    },
    {
      id: 'pressure-fed-systems', title: 'Pressure-Fed Feed Systems', category: 'propulsion', icon: '🎈',
      description: 'Pushing propellants into the chamber with regulated helium or nitrogen, or self-pressurizing nitrous. Simple and robust, but tank pressure limits chamber pressure and tank mass grows quickly.',
      requires: ['liquid-rocketry', 'combustion-chamber-design'], tags: ['pressure-fed', 'helium', 'regulator']
    },
    {
      id: 'regenerative-cooling', title: 'Regenerative Cooling', category: 'propulsion', icon: '❄️',
      description: 'Routing fuel through channels in the chamber and nozzle walls to absorb heat before injection, enabling long-duration burns. Channel geometry is driven by heat-flux analysis and coolant boiling limits.',
      requires: ['pressure-fed-systems', 'heat-transfer', 'cnc-machining'], tags: ['cooling', 'regen', 'heat-flux']
    },
    {
      id: 'pump-fed-concepts', title: 'Pump-Fed Engine Cycles', category: 'propulsion', icon: '⚙️',
      description: 'Turbopumps, gas-generator, expander and staged-combustion cycles that decouple chamber pressure from tank pressure. Necessary for lightweight tanks and high-performance orbital-class engines.',
      requires: ['regenerative-cooling', 'fea-analysis', 'cfd-analysis'], tags: ['turbopump', 'engine-cycle', 'gas-generator']
    },
    {
      id: 'thrust-vector-control', title: 'Thrust Vector Control', category: 'propulsion', icon: '🎯',
      description: 'Gimbaling the motor or nozzle with servos to point thrust and steer the vehicle without fins. Demands tight actuator bandwidth, a solid attitude estimate and static-fire validation.',
      requires: ['flight-computers', 'control-theory', 'test-stand'], tags: ['tvc', 'gimbal', 'active-control']
    },

    /* ------------------------------------------------------------------ Avionics */
    {
      id: 'electronics-basics', title: 'Electronics Fundamentals', category: 'avionics', icon: '🔌',
      description: 'Ohm\'s law, voltage dividers, transistors, logic levels and reading datasheets. Every altimeter, igniter circuit and flight computer builds on these basics.',
      requires: [], tags: ['electronics', 'circuits', 'basics']
    },
    {
      id: 'commercial-altimeters', title: 'COTS Altimeters', category: 'avionics', icon: '📟',
      description: 'Configuring and wiring commercial altimeters such as the PerfectFlite StratoLogger, Missile Works RRC3 or Eggtimer Quark. Includes arming switches, beep-code checks and downloading flight data.',
      requires: ['electronics-basics', 'rocketry-fundamentals'], tags: ['altimeter', 'cots', 'barometric']
    },
    {
      id: 'pyro-channels', title: 'Pyro Channels & E-Match Firing', category: 'avionics', icon: '⚡',
      description: 'MOSFET-switched pyro outputs, continuity sensing and current budgets for firing e-matches. Includes safe arming practices so nothing fires on the pad or the workbench.',
      requires: ['electronics-basics', 'commercial-altimeters'], tags: ['pyro', 'mosfet', 'arming']
    },
    {
      id: 'rf-fundamentals', title: 'RF & Antenna Fundamentals', category: 'avionics', icon: '📡',
      description: 'Link budgets, antenna polarization, Fresnel zones and ISM/amateur band rules (an amateur radio license unlocks the 70 cm and 33 cm bands). Determines whether you hear your rocket at 30,000 ft.',
      requires: ['electronics-basics'], tags: ['rf', 'antenna', 'ham-radio']
    },
    {
      id: 'gps-tracking', title: 'GPS Tracking', category: 'avionics', icon: '🛰️',
      description: 'Flying a GPS tracker (e.g. Featherweight, Eggtimer, BigRedBee) that downlinks position to a ground receiver. Turns hours of searching cornfields into a walk straight to the rocket.',
      requires: ['rf-fundamentals', 'commercial-altimeters'], tags: ['gps', 'tracking', 'recovery']
    },
    {
      id: 'sensors-imu', title: 'Flight Sensors: IMU, Baro & Mag', category: 'avionics', icon: '🧭',
      description: 'Interfacing accelerometers, gyroscopes, barometers and magnetometers over I²C/SPI, with calibration, range selection (high-g accels for boost) and sample-rate trade-offs.',
      requires: ['electronics-basics', 'embedded-programming'], tags: ['imu', 'barometer', 'sensors']
    },
    {
      id: 'electronics-pcb-design', title: 'PCB Design', category: 'avionics', icon: '🟩',
      description: 'Schematic capture and board layout in KiCad: power planes, decoupling, RF-aware routing and vibration-tolerant component choices. Custom boards replace fragile breadboard stacks.',
      requires: ['electronics-basics', 'soldering-harnessing'], tags: ['pcb', 'kicad', 'layout']
    },
    {
      id: 'flight-computers', title: 'Flight Computers', category: 'avionics', icon: '🧠',
      description: 'A student-researched-and-designed (SRAD) flight computer combining sensors, logging, state estimation and pyro control on custom hardware. The brain for staging, active control and telemetry.',
      requires: ['embedded-programming', 'sensors-imu', 'electronics-pcb-design'], tags: ['srad', 'avionics', 'microcontroller']
    },
    {
      id: 'telemetry-radio', title: 'Telemetry Radio', category: 'avionics', icon: '📻',
      description: 'Live downlink of altitude, velocity, GPS and system health using LoRa or FSK radios. Real-time data means failures are understood even if hardware is never recovered.',
      requires: ['rf-fundamentals', 'embedded-programming', 'gps-tracking'], tags: ['telemetry', 'lora', 'downlink']
    },
    {
      id: 'redundant-avionics', title: 'Redundant Avionics', category: 'avionics', icon: '♊',
      description: 'Two independent altimeters, batteries and switches for every recovery event, as required by Tripoli for L3 and most competition flights. No single failure should cost you the rocket.',
      requires: ['pyro-channels', 'commercial-altimeters', 'electronics-pcb-design'], tags: ['redundancy', 'reliability', 'l3']
    },

    /* ------------------------------------------------------------------ Software */
    {
      id: 'programming-basics', title: 'Programming Fundamentals', category: 'software', icon: '⌨️',
      description: 'Python for analysis and scripting, C/C++ for microcontrollers, plus version control with Git. The common thread through simulation, data analysis and flight software.',
      requires: [], tags: ['python', 'c++', 'git']
    },
    {
      id: 'cad-design', title: 'CAD Design', category: 'software', icon: '📏',
      description: 'Parametric 3D modeling, assemblies and drawings in tools like Fusion 360, Onshape or SolidWorks. Every printed, machined or laid-up part starts as a well-constrained model.',
      requires: ['engineering-math'], tags: ['cad', 'fusion360', 'onshape']
    },
    {
      id: 'openrocket-simulation', title: 'OpenRocket Simulation', category: 'software', icon: '🖥️',
      description: 'Modeling rockets in OpenRocket (or RockSim) to predict stability, apogee, velocity off the rail and descent rates. The required sanity check before every high-power flight.',
      requires: ['stability-cp-cg', 'programming-basics'], tags: ['openrocket', 'simulation', 'apogee']
    },
    {
      id: 'flight-data-analysis', title: 'Flight Data Analysis', category: 'software', icon: '📈',
      description: 'Plotting and interpreting altimeter and IMU logs, comparing actual vs. simulated flights and back-calculating Cd. Closing the loop between prediction and reality.',
      requires: ['programming-basics', 'commercial-altimeters'], tags: ['data', 'analysis', 'python']
    },
    {
      id: 'trajectory-simulation', title: 'Trajectory Simulation (RocketPy)', category: 'software', icon: '🌍',
      description: '6-DOF trajectory simulation with RocketPy or custom code using real atmospheric/wind models, custom drag curves and parachute dynamics. Goes well beyond what OpenRocket can model.',
      requires: ['openrocket-simulation', 'programming-basics', 'physics-mechanics'], tags: ['rocketpy', '6dof', 'trajectory']
    },
    {
      id: 'monte-carlo-dispersion', title: 'Monte Carlo Dispersion Analysis', category: 'software', icon: '🎲',
      description: 'Running thousands of simulations with randomized wind, thrust, mass and Cd to map landing ellipses and apogee spread. Required for high-altitude FAA waivers and range safety sign-off.',
      requires: ['trajectory-simulation', 'flight-data-analysis'], tags: ['monte-carlo', 'dispersion', 'range-safety']
    },
    {
      id: 'embedded-programming', title: 'Embedded Programming', category: 'software', icon: '🔧',
      description: 'Writing firmware for microcontrollers (Arduino, STM32, ESP32, Teensy): interrupts, timers, I²C/SPI/UART and real-time loops. Flight software must be deterministic and never hang.',
      requires: ['programming-basics', 'electronics-basics'], tags: ['firmware', 'microcontroller', 'rtos']
    },
    {
      id: 'kalman-filtering', title: 'Kalman Filtering & State Estimation', category: 'software', icon: '🔮',
      description: 'Fusing noisy barometer and accelerometer (and gyro/GPS) data into a best estimate of altitude, velocity and attitude. The backbone of apogee detection, airbrakes and guidance.',
      requires: ['sensors-imu', 'engineering-math', 'flight-data-analysis'], tags: ['kalman', 'sensor-fusion', 'estimation']
    },
    {
      id: 'cfd-analysis', title: 'CFD Analysis', category: 'software', icon: '🌪️',
      description: 'Computational fluid dynamics in tools like OpenFOAM, ANSYS Fluent or SimScale to resolve drag, shock structure and pressure distributions. Validates hand estimates for supersonic airframes and nozzles.',
      requires: ['fluid-mechanics', 'cad-design', 'drag-estimation'], tags: ['cfd', 'openfoam', 'simulation']
    },
    {
      id: 'fea-analysis', title: 'FEA Analysis', category: 'software', icon: '🕸️',
      description: 'Finite element analysis of stresses, deflections and thermal loads in bulkheads, fin cans, motor cases and tanks. Includes meshing, boundary conditions and sanity-checking against hand calcs.',
      requires: ['cad-design', 'materials-science'], tags: ['fea', 'stress', 'simulation']
    },
    {
      id: 'hardware-in-the-loop', title: 'Hardware-in-the-Loop Testing', category: 'software', icon: '🔁',
      description: 'Feeding simulated sensor data from a trajectory model into the real flight computer to exercise its software end-to-end. Finds state-machine bugs on the bench instead of in the sky.',
      requires: ['flight-computers', 'trajectory-simulation'], tags: ['hil', 'verification', 'flight-software']
    },

    /* ------------------------------------------------------------------ Recovery */
    {
      id: 'recovery-basics', title: 'Recovery Basics', category: 'recovery', icon: '🪂',
      description: 'Motor-ejection deployment, parachutes and streamers, wadding and heat protection. Every rocket must come back at a safe descent rate to be flown again.',
      requires: ['rocketry-fundamentals'], tags: ['parachute', 'streamer', 'ejection']
    },
    {
      id: 'parachute-sizing', title: 'Parachute Sizing & Descent Rates', category: 'recovery', icon: '☂️',
      description: 'Calculating canopy size from mass, Cd and target descent rate (~15–20 ft/s main, 50–100 ft/s drogue), and estimating opening shock and drift.',
      requires: ['recovery-basics', 'physics-mechanics'], tags: ['parachute', 'descent-rate', 'drift']
    },
    {
      id: 'shock-cords-harness', title: 'Shock Cords & Recovery Hardware', category: 'recovery', icon: '🪢',
      description: 'Tubular Kevlar and nylon harnesses, quick links, swivels and Nomex blankets sized for ejection and opening loads. Prevents zippering and separated sections.',
      requires: ['recovery-basics'], tags: ['kevlar', 'shock-cord', 'nomex']
    },
    {
      id: 'ejection-charges', title: 'Ejection Charge Sizing', category: 'recovery', icon: '💥',
      description: 'Sizing black-powder (FFFFg) charges from compartment volume and target pressure, and using shear pins to prevent premature separation. Always verified by ground test.',
      requires: ['recovery-basics', 'pyro-channels'], tags: ['black-powder', 'shear-pins', 'separation']
    },
    {
      id: 'dual-deploy-recovery', title: 'Dual-Deploy Recovery', category: 'recovery', icon: '🎏',
      description: 'A small drogue at apogee and the main parachute at low altitude (typically 500–1000 ft), both fired by altimeters. Keeps high flights from drifting miles downrange.',
      requires: ['ejection-charges', 'parachute-sizing', 'shock-cords-harness'], tags: ['dual-deploy', 'drogue', 'main']
    },

    /* ------------------------------------------------------------------ Manufacturing */
    {
      id: 'shop-fundamentals', title: 'Shop Fundamentals', category: 'manufacturing', icon: '🪚',
      description: 'Shop safety, measuring and marking, drilling, sanding and the proper use of hand and power tools. The craftsmanship baseline for building anything that flies.',
      requires: [], tags: ['shop', 'safety', 'hand-tools']
    },
    {
      id: '3d-printing', title: '3D Printing', category: 'manufacturing', icon: '🖨️',
      description: 'FDM and resin printing of nose cones, fin jigs, avionics sleds and fixtures in PLA, PETG, ABS, nylon or CF-nylon. Fast iteration from CAD to hardware.',
      requires: ['cad-design', 'shop-fundamentals'], tags: ['3d-printing', 'fdm', 'prototyping']
    },
    {
      id: 'manual-machining', title: 'Manual Lathe & Mill', category: 'manufacturing', icon: '🔩',
      description: 'Turning, facing, boring, threading and milling aluminum, steel and graphite on manual machines. Needed for bulkheads, motor closures and nozzles.',
      requires: ['shop-fundamentals', 'materials-science'], tags: ['lathe', 'mill', 'machining']
    },
    {
      id: 'cnc-machining', title: 'CNC Machining', category: 'manufacturing', icon: '🏭',
      description: 'CAM toolpaths, work-holding, feeds and speeds and tolerancing for CNC mills and lathes. Produces precise, repeatable parts like tank end caps, injectors and gimbal mounts.',
      requires: ['manual-machining', 'cad-design'], tags: ['cnc', 'cam', 'tolerancing']
    },
    {
      id: 'composite-layup', title: 'Composite Layup', category: 'manufacturing', icon: '🧶',
      description: 'Wet layup, vacuum bagging, prepreg and mold making for fiberglass and carbon parts. Includes resin selection, cure schedules and surface finishing.',
      requires: ['materials-science', 'shop-fundamentals'], tags: ['layup', 'vacuum-bagging', 'carbon']
    },
    {
      id: 'soldering-harnessing', title: 'Soldering & Wire Harnesses', category: 'manufacturing', icon: '🪛',
      description: 'Through-hole and SMD soldering, crimped connectors, strain relief and vibration-proof harness routing. Bad solder joints have downed more rockets than bad code.',
      requires: ['electronics-basics', 'shop-fundamentals'], tags: ['soldering', 'harness', 'crimping']
    },

    /* ------------------------------------------------------------------ Testing & Ground Systems */
    {
      id: 'launch-ops-safety', title: 'Launch Ops & Safety', category: 'testing', icon: '🦺',
      description: 'NAR/Tripoli safety codes, range safety officer procedures, pad distances, FAA waivers and checklists. The non-negotiable discipline that keeps everyone safe and launch sites open.',
      requires: ['rocketry-fundamentals'], tags: ['safety', 'rso', 'checklists']
    },
    {
      id: 'launch-control-systems', title: 'Launch Control Systems', category: 'testing', icon: '🔴',
      description: 'Remote wired or wireless launch controllers with key switches, continuity checks and relay boxes at the pad. Safe, positive control of ignition at long standoff distances.',
      requires: ['electronics-basics', 'launch-ops-safety'], tags: ['launch-controller', 'relay', 'ignition']
    },
    {
      id: 'data-acquisition', title: 'Data Acquisition (DAQ)', category: 'testing', icon: '📶',
      description: 'Load cells, pressure transducers, thermocouples and high-rate ADCs feeding a logging system. Turns every test into quantitative data instead of video and guesswork.',
      requires: ['electronics-basics', 'embedded-programming'], tags: ['daq', 'load-cell', 'transducers']
    },
    {
      id: 'test-stand', title: 'Test Stand', category: 'testing', icon: '🏗️',
      description: 'A rigid, anchored thrust structure with load-cell mounting, blast shielding and remote ignition for static fires. Designed for well beyond the motor\'s peak thrust.',
      requires: ['manual-machining', 'launch-ops-safety', 'launch-control-systems'], tags: ['test-stand', 'thrust', 'infrastructure']
    },
    {
      id: 'static-fire-testing', title: 'Static Fire Testing', category: 'testing', icon: '🔥',
      description: 'Firing motors and engines on a test stand to measure thrust curves, chamber pressure and total impulse. Validates designs and simulations before committing to flight.',
      requires: ['test-stand', 'data-acquisition', 'solid-motor-fundamentals'], tags: ['static-fire', 'thrust-curve', 'validation']
    },
    {
      id: 'hydrostatic-proof-testing', title: 'Hydrostatic Proof Testing', category: 'testing', icon: '🫗',
      description: 'Pressurizing cases and tanks with water to 1.5× maximum expected operating pressure, behind a barrier, to verify integrity. Water stores little energy, so failures are safe instead of explosive.',
      requires: ['pressure-vessel-design', 'launch-ops-safety'], tags: ['proof-test', 'hydrostatic', 'pressure']
    },
    {
      id: 'ground-support-equipment', title: 'Ground Support Equipment (GSE)', category: 'testing', icon: '⛽',
      description: 'Remote fill, vent, dump and pressurization panels, quick disconnects and umbilicals for hybrid and liquid vehicles. Lets the crew load propellants without anyone near the pad.',
      requires: ['fluid-systems', 'launch-control-systems', 'data-acquisition'], tags: ['gse', 'fill', 'umbilical']
    },
    {
      id: 'cold-flow-testing', title: 'Cold Flow Testing', category: 'testing', icon: '🧊',
      description: 'Flowing water or inert fluids through tanks, valves and injectors to measure discharge coefficients, pressure drops and spray patterns before any hot fire.',
      requires: ['injector-design', 'ground-support-equipment', 'hydrostatic-proof-testing'], tags: ['cold-flow', 'cd', 'injector']
    },
    {
      id: 'liquid-hot-fire', title: 'Liquid Engine Hot-Fire Campaign', category: 'testing', icon: '☄️',
      description: 'A progressive series of short-to-full-duration hot fires of a liquid engine with automated sequencing and abort logic. Proves the engine, feed system and GSE together.',
      requires: ['liquid-rocketry', 'cold-flow-testing', 'static-fire-testing', 'igniters'], tags: ['hot-fire', 'liquid', 'sequencing']
    },

    /* ------------------------------------------------------------------ Vehicles & Milestones */
    {
      id: 'model-rocketry', title: 'Model Rocketry', category: 'vehicles', icon: '🎈',
      description: 'Building and flying low-power kit rockets on A–G motors under the NAR model rocket safety code. Where build skills, launch habits and recovery basics are learned.',
      requires: ['rocketry-fundamentals', 'launch-ops-safety', 'recovery-basics'], tags: ['model-rocket', 'estes', 'low-power']
    },
    {
      id: 'l1-rocketry', title: 'L1 Rocketry', category: 'vehicles', icon: '🥉',
      description: 'NAR/Tripoli Level 1 high-power certification: successfully fly and recover a rocket on an H or I motor. The entry ticket to high-power rocketry.',
      requires: ['model-rocketry', 'solid-motor-fundamentals', 'airframe-construction'], tags: ['certification', 'high-power', 'tripoli']
    },
    {
      id: 'l2-rocketry', title: 'L2 Rocketry', category: 'vehicles', icon: '🥈',
      description: 'Level 2 certification: pass the written exam and fly a J, K or L motor with successful recovery. Unlocks research motors with Tripoli and more serious vehicles.',
      requires: ['l1-rocketry', 'openrocket-simulation'], tags: ['certification', 'j-motor', 'tripoli']
    },
    {
      id: 'l3-rocketry', title: 'L3 Rocketry', category: 'vehicles', icon: '🥇',
      description: 'Level 3 certification on an M-class or larger motor, with a design package reviewed by a Tripoli TAP or NAR L3CC. Typically includes redundant electronic dual deployment.',
      requires: ['l2-rocketry', 'dual-deploy-recovery', 'redundant-avionics'], tags: ['certification', 'm-motor', 'l3cc']
    },
    {
      id: 'apogee-10k', title: '10k ft Apogee', category: 'vehicles', icon: '🏔️',
      description: 'Reaching 10,000 ft AGL, the classic Spaceport America Cup target altitude. Requires dual deploy and GPS tracking to recover reliably.',
      requires: ['l2-rocketry', 'dual-deploy-recovery', 'gps-tracking'], tags: ['milestone', 'altitude', 'sa-cup']
    },
    {
      id: 'supersonic-flight', title: 'Supersonic Flight', category: 'vehicles', icon: '💫',
      description: 'Breaking Mach 1 with a vehicle that stays stable through the transonic region and keeps its fins attached. Demands careful CP-shift and flutter analysis.',
      requires: ['l2-rocketry', 'transonic-aerodynamics', 'fin-flutter-analysis'], tags: ['milestone', 'mach-1', 'supersonic']
    },
    {
      id: 'two-stage-rocketry', title: 'Two-Stage Rocketry', category: 'vehicles', icon: '🚀',
      description: 'A booster and sustainer separating in flight, with the sustainer motor ignited after separation. Doubles the engineering: two recoveries, staging timing and separation dynamics.',
      requires: ['l2-rocketry', 'interstages'], tags: ['staging', 'booster', 'sustainer']
    },
    {
      id: 'mature-two-stage-rocketry', title: 'Mature Two-Stage Rocketry', category: 'vehicles', icon: '🛰️',
      description: 'Repeatable two-stage flights where a flight computer handles staging decisions, tilt lockouts and recovery of both stages. The stepping stone to extreme-altitude vehicles.',
      requires: ['two-stage-rocketry', 'flight-computers'], tags: ['staging', 'reliability', 'srad']
    },
    {
      id: 'apogee-30k', title: '30k ft Apogee', category: 'vehicles', icon: '🌄',
      description: 'Reaching 30,000 ft AGL, near the airliner cruise altitude, which requires FAA waivers, dispersion analysis and live telemetry to recover reliably.',
      requires: ['l3-rocketry', 'supersonic-flight', 'telemetry-radio', 'monte-carlo-dispersion'], tags: ['milestone', 'altitude', 'faa-waiver']
    },
    {
      id: 'guided-rocket', title: 'Actively Guided Rocket', category: 'vehicles', icon: '🧭',
      description: 'A rocket that holds attitude or follows a commanded trajectory using TVC, with flight software verified through hardware-in-the-loop testing.',
      requires: ['thrust-vector-control', 'hardware-in-the-loop', 'kalman-filtering'], tags: ['guidance', 'tvc', 'active-control']
    },
    {
      id: 'liquid-rocket-flight', title: 'Liquid Rocket Flight', category: 'vehicles', icon: '🌠',
      description: 'Launching a liquid-bipropellant vehicle after a qualified hot-fire campaign, with remote propellant loading and a flight computer handling the main valves.',
      requires: ['liquid-hot-fire', 'flight-computers', 'ground-support-equipment'], tags: ['liquid', 'milestone', 'bipropellant']
    },
    {
      id: 'spaceshot', title: 'Spaceshot (Kármán Line)', category: 'vehicles', icon: '🌌',
      description: 'Crossing 100 km (~328,000 ft), as first done by amateurs with CSXT\'s GoFast in 2004 and by students with USC RPL\'s Traveler IV in 2019. Requires mastery of staging, aero heating, high-altitude recovery and range safety.',
      requires: ['mature-two-stage-rocketry', 'apogee-30k', 'thermal-protection', 'redundant-avionics'], tags: ['milestone', 'karman-line', 'space']
    }
  ];
})(window.PSP);
