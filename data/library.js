/* Petro Space Program — optional tech library (advanced / exotic / niche techs).
 * Not part of the main seed; users add these from the editor's library browser.
 * `requires` reference either other library ids or seed ids (data/seed.js). No id here
 * may duplicate a seed id or a seed concept. See SPEC.md. */
(function (PSP) {
  'use strict';

  PSP.LIBRARY = [
    /* ---------------- Propulsion ---------------- */
    {
      id: 'paraffin-hybrid-grains',
      title: 'Paraffin Hybrid Fuel Grains',
      category: 'propulsion',
      icon: '🕯️',
      description: 'Liquefying paraffin-wax fuels entrain droplets from a melt layer, giving regression rates 3–4× higher than HTPB. Enables single-port grains with good volumetric loading, but needs additives for structural strength.',
      requires: ['hybrid-motors', 'static-fire-testing'],
      tags: ['hybrid', 'paraffin', 'regression-rate']
    },
    {
      id: 'nitrous-self-pressurization-modeling',
      title: 'Nitrous Self-Pressurization Modelling',
      category: 'propulsion',
      icon: '🫙',
      description: 'Two-phase equilibrium and non-equilibrium tank-blowdown models (e.g. Dyer/SPI-HEM injector flow) for saturated N2O. Predicts the falling tank pressure, mass flow and thrust tail-off that simple incompressible models get wrong.',
      requires: ['hybrid-motors', 'pressure-fed-systems', 'thermodynamics'],
      tags: ['nitrous', 'two-phase', 'blowdown']
    },
    {
      id: 'graphite-throat-inserts',
      title: 'Graphite & Erosion-Resistant Throats',
      category: 'propulsion',
      icon: '⚫',
      description: 'Machined graphite, carbon-carbon or tungsten throat inserts that hold their area through long, hot burns. Covers throat-erosion prediction, insert retention and thermal-shock cracking.',
      requires: ['research-solid-motors', 'nozzle-design', 'cnc-machining'],
      tags: ['nozzle', 'graphite', 'erosion']
    },
    {
      id: 'pintle-injector',
      title: 'Pintle Injector',
      category: 'propulsion',
      icon: '📍',
      description: 'A central pintle sprays one propellant radially into an annular sheet of the other. Inherently stable combustion and easy deep throttling, famously used on the Apollo LM descent engine and Merlin.',
      requires: ['injector-design', 'cold-flow-testing'],
      tags: ['injector', 'throttling', 'liquid']
    },
    {
      id: 'combustion-instability-analysis',
      title: 'Combustion Instability Analysis',
      category: 'propulsion',
      icon: '📳',
      description: 'High-speed pressure transducers and FFTs to spot chugging, buzzing and acoustic modes, plus fixes like injector stiffness, baffles and acoustic cavities. What separates a working engine from a hard start.',
      requires: ['combustion-chamber-design', 'liquid-hot-fire', 'data-acquisition'],
      tags: ['instability', 'acoustics', 'fft']
    },
    {
      id: 'ablative-chamber',
      title: 'Ablative Combustion Chambers',
      category: 'propulsion',
      icon: '🪵',
      description: 'Silica- or carbon-phenolic liners char and erode in a controlled way to protect the chamber wall. A simple, uncooled route to long liquid burns at the cost of reusability.',
      requires: ['combustion-chamber-design', 'composite-layup', 'thermal-protection'],
      tags: ['thermal', 'phenolic', 'chamber']
    },
    {
      id: 'film-cooling',
      title: 'Film Cooling',
      category: 'propulsion',
      icon: '💧',
      description: 'Inject a fuel-rich film along the chamber wall through dedicated orifices or a boundary-layer ring. Cuts wall heat flux dramatically for a small Isp penalty.',
      requires: ['combustion-chamber-design', 'heat-transfer'],
      tags: ['cooling', 'thermal', 'liquid']
    },
    {
      id: 'additive-regen-chamber',
      title: '3D-Printed Regen Chamber (Metal AM)',
      category: 'propulsion',
      icon: '🖨️',
      description: 'Laser powder-bed fused copper or Inconel chamber with integral conformal cooling channels. Unlocks channel shapes impossible to machine, but demands powder removal and CT inspection.',
      requires: ['regenerative-cooling', '3d-printing', 'nondestructive-inspection'],
      tags: ['additive', 'regen', 'inconel', 'grcop']
    },
    {
      id: 'aerospike-nozzle',
      title: 'Aerospike Nozzle',
      category: 'propulsion',
      icon: '🗼',
      description: 'A truncated plug nozzle whose free outer boundary self-adjusts to ambient pressure, giving near-optimal expansion at every altitude. Cooling the spike and machining the contour are the hard parts.',
      requires: ['nozzle-design', 'regenerative-cooling', 'cfd-analysis'],
      tags: ['nozzle', 'altitude-compensating', 'exotic']
    },
    {
      id: 'cryogenic-lox-handling',
      title: 'Cryogenic LOX Handling',
      category: 'propulsion',
      icon: '❄️',
      description: 'Oxygen-clean components, cryo-rated valves and seals, dewar transfer, chilldown procedures and boil-off venting. The gateway to LOX/ethanol and LOX/kerosene engines.',
      requires: ['liquid-rocketry', 'ground-support-equipment'],
      tags: ['cryogenic', 'lox', 'o2-cleaning']
    },
    {
      id: 'lox-ethanol-engine',
      title: 'LOX / Ethanol Engine',
      category: 'propulsion',
      icon: '🍶',
      description: 'The V-2 and Bell X-1 (XLR11) heritage propellant pair: water-diluted ethanol (~75%) gives a cool, forgiving flame and a good regen coolant while LOX lifts Isp well above nitrous engines. A classic first cryogenic engine.',
      requires: ['cryogenic-lox-handling', 'regenerative-cooling'],
      tags: ['lox', 'ethanol', 'cryogenic']
    },
    {
      id: 'lox-methane-engine',
      title: 'LOX / Methane Engine',
      category: 'propulsion',
      icon: '🟦',
      description: 'A dual-cryogenic bipropellant engine burning liquid methane — clean-burning, low-coking and suited to reuse. Requires managing two cryogens and their chilldown sequencing.',
      requires: ['lox-ethanol-engine', 'liquid-hot-fire'],
      tags: ['methalox', 'cryogenic', 'liquid']
    },
    {
      id: 'tripropellant-engine',
      title: 'Tripropellant Engine',
      category: 'propulsion',
      icon: '🔱',
      description: 'An engine that switches or blends fuels mid-burn (e.g. kerosene then hydrogen, or an ethanol/methane mix), or adds a third reactant to boost density-Isp. Demands dual-fuel injectors and careful mixture-ratio control.',
      requires: ['lox-methane-engine', 'combustion-instability-analysis'],
      tags: ['tripropellant', 'exotic', 'mixture-ratio']
    },
    {
      id: 'autogenous-pressurization',
      title: 'Autogenous Tank Pressurization',
      category: 'propulsion',
      icon: '🫧',
      description: 'Pressurize propellant tanks with propellant vapor tapped from a heat exchanger instead of carried helium or nitrogen. Saves pressurant mass and plumbing at the cost of thermal complexity.',
      requires: ['cryogenic-lox-handling', 'pressure-fed-systems', 'heat-transfer'],
      tags: ['pressurization', 'heat-exchanger', 'cryogenic']
    },
    {
      id: 'electric-pump-fed-cycle',
      title: 'Electric Pump-Fed Cycle',
      category: 'propulsion',
      icon: '🔋',
      description: 'BLDC motors and battery packs drive propellant pumps, as on Rocket Lab\'s Rutherford. Lets tanks run at low pressure and lighter, while avoiding turbine hot-gas machinery.',
      requires: ['pump-fed-concepts', 'electronics-pcb-design', 'embedded-programming'],
      tags: ['pump-fed', 'bldc', 'cycle']
    },
    {
      id: 'deep-throttling-engine',
      title: 'Deep-Throttling Liquid Engine',
      category: 'propulsion',
      icon: '🎚️',
      description: 'Closed-loop control of chamber pressure across a 3:1 or wider range using servo valves while keeping injector stiffness. A prerequisite for propulsive landing.',
      requires: ['pintle-injector', 'liquid-hot-fire', 'control-theory'],
      tags: ['throttling', 'control', 'servo-valve']
    },
    {
      id: 'cold-gas-rcs',
      title: 'Cold-Gas RCS',
      category: 'propulsion',
      icon: '💨',
      description: 'Nitrogen or CO2 thrusters fired by solenoid valves for roll control and attitude hold. Simple, clean and the classic first step into active attitude control.',
      requires: ['fluid-systems', 'flight-computers', 'control-theory'],
      tags: ['rcs', 'attitude', 'cold-gas']
    },
    {
      id: 'amateur-ion-thruster',
      title: 'Amateur Ion / Electrostatic Thruster',
      category: 'propulsion',
      icon: '⚡',
      description: 'Gridded ion or Hall-effect thruster in a home-built vacuum chamber, measuring micronewton thrust on a torsion balance. A deep dive into high-voltage supplies and plasma physics.',
      requires: ['electronics-pcb-design', 'data-acquisition', 'rocketry-fundamentals'],
      tags: ['electric-propulsion', 'vacuum', 'plasma']
    },

    /* ---------------- Structures & Materials ---------------- */
    {
      id: 'filament-winding',
      title: 'Carbon-Fiber Filament Winding',
      category: 'structures',
      icon: '🧵',
      description: 'Wind resin-wetted tow onto a rotating mandrel at chosen helical and hoop angles. Produces strong, lightweight tubes and motor cases with repeatable, analyzable layups.',
      requires: ['composite-airframes', 'cnc-filament-winder-build'],
      tags: ['composites', 'carbon-fiber', 'winding']
    },
    {
      id: 'copv-design',
      title: 'COPV Design',
      category: 'structures',
      icon: '🛢️',
      description: 'Composite overwrapped pressure vessel: a thin metal or polymer liner wound with carbon fiber, autofrettaged and proof-tested. Delivers far higher pressure-to-mass than all-metal tanks.',
      requires: ['filament-winding', 'custom-high-pressure-tanks', 'fea-analysis'],
      tags: ['copv', 'pressure-vessel', 'composites']
    },
    {
      id: 'isogrid-structures',
      title: 'Isogrid / Orthogrid Structures',
      category: 'structures',
      icon: '🔺',
      description: 'Machine triangular or rectangular rib patterns into tank walls and adapters for high buckling strength at low mass. Sized with FEA and classical isogrid panel equations.',
      requires: ['cnc-machining', 'fea-analysis'],
      tags: ['isogrid', 'lightweighting', 'buckling']
    },
    {
      id: 'launch-tower-design',
      title: 'Launch Rail & Tower Design',
      category: 'structures',
      icon: '🗼',
      description: 'A tall rail or tower-guided launcher sized for rail-exit velocity, wind loading, blast deflection and tip-over loads, plus erection and leveling hardware. Essential for heavy, slow-starting liquid and hybrid vehicles.',
      requires: ['rail-buttons-launch-rails', 'fea-analysis', 'manual-machining'],
      tags: ['launch-rail', 'tower', 'infrastructure']
    },

    /* ---------------- Aerodynamics ---------------- */
    {
      id: 'wind-tunnel-testing',
      title: 'Wind Tunnel Testing',
      category: 'aerodynamics',
      icon: '🌪️',
      description: 'Build or rent a low-speed tunnel and measure drag and normal-force coefficients on scale models with a load-cell sting balance. Ground truth for your CFD and simulation inputs.',
      requires: ['cfd-analysis', 'data-acquisition'],
      tags: ['wind-tunnel', 'validation', 'drag']
    },
    {
      id: 'canard-roll-control',
      title: 'Canard Roll Control',
      category: 'aerodynamics',
      icon: '🎯',
      description: 'Actively deflected canards stabilize or command roll using a gyro-based PID loop. Excellent for stable onboard video and as a stepping stone to full guidance.',
      requires: ['fin-design', 'kalman-filtering', 'control-theory'],
      tags: ['canards', 'roll-control', 'pid']
    },

    /* ---------------- Avionics & Electronics ---------------- */
    {
      id: 'srad-gps-receiver',
      title: 'SRAD GPS Receiver Integration',
      category: 'avionics',
      icon: '🛰️',
      description: 'Integrate a bare GNSS module with a custom RF front end, patch antenna and firmware free of COCOM limits (many receivers drop fix above ~18 km or ~515 m/s) for high-altitude, high-velocity fixes. Includes antenna placement, ground-plane design and keeping carbon fiber out of the antenna\'s view.',
      requires: ['gps-tracking', 'electronics-pcb-design', 'rf-fundamentals'],
      tags: ['gnss', 'rf', 'srad']
    },
    {
      id: 'star-tracker-attitude',
      title: 'Star-Tracker Attitude Determination',
      category: 'avionics',
      icon: '✨',
      description: 'A camera and star-catalog matching algorithm that gives absolute attitude above the atmosphere, correcting gyro drift for exo-atmospheric pointing and science payloads.',
      requires: ['kalman-filtering', 'flight-computers'],
      tags: ['attitude', 'star-tracker', 'computer-vision']
    },
    {
      id: 'redundant-avionics-voting',
      title: 'Voting Flight Computers',
      category: 'avionics',
      icon: '🗳️',
      description: 'Three dissimilar SRAD flight computers with cross-strapped power and majority voting on critical events like staging and deployment, going beyond the simple dual-altimeter redundancy rule.',
      requires: ['redundant-avionics', 'flight-computers'],
      tags: ['redundancy', 'reliability', 'fault-tolerance']
    },
    {
      id: 'sdr-ground-station',
      title: 'SDR Ground Station',
      category: 'avionics',
      icon: '📻',
      description: 'Software-defined radios (RTL-SDR, HackRF, USRP) with GNU Radio flowgraphs to demodulate, log and visualize telemetry, and to sniff and debug your own RF links.',
      requires: ['telemetry-radio', 'rf-fundamentals', 'programming-basics'],
      tags: ['sdr', 'ground-station', 'gnu-radio']
    },
    {
      id: 'antenna-tracker',
      title: 'Automatic Antenna Tracker',
      category: 'avionics',
      icon: '📶',
      description: 'A pan-tilt ground station that points a high-gain antenna at the rocket using downlinked GPS positions. Extends telemetry range to tens of kilometers for high-altitude flights.',
      requires: ['sdr-ground-station', 'gps-tracking', 'embedded-programming'],
      tags: ['ground-station', 'tracking', 'rf']
    },
    {
      id: 'rotating-camera-payload',
      title: 'Rotating / Despun Camera Payload',
      category: 'avionics',
      icon: '🎥',
      description: 'A motor-driven camera module counter-rotates against vehicle roll using gyro feedback for stable footage. A compact mechatronics and control-loop challenge.',
      requires: ['sensors-imu', 'control-theory', '3d-printing'],
      tags: ['camera', 'payload', 'stabilization']
    },

    /* ---------------- Software & Simulation ---------------- */
    {
      id: 'flight-computer-rtos',
      title: 'SRAD Flight Software on an RTOS',
      category: 'software',
      icon: '⏱️',
      description: 'Structure flight software as prioritized tasks on FreeRTOS or Zephyr with deterministic sensor sampling, state machine and logging. Brings real-time guarantees and testable modules.',
      requires: ['embedded-programming', 'flight-computers'],
      tags: ['rtos', 'freertos', 'flight-software']
    },
    {
      id: 'model-predictive-guidance',
      title: 'Model-Predictive Guidance',
      category: 'software',
      icon: '🧠',
      description: 'Onboard optimization (MPC or convex-optimization powered descent guidance) that re-plans the trajectory every cycle under actuator and state constraints. The algorithmic core of precision landing.',
      requires: ['trajectory-simulation', 'kalman-filtering', 'hardware-in-the-loop'],
      tags: ['guidance', 'mpc', 'optimization']
    },

    /* ---------------- Recovery ---------------- */
    {
      id: 'parafoil-guided-recovery',
      title: 'Parafoil Guided Recovery',
      category: 'recovery',
      icon: '🪁',
      description: 'A ram-air parafoil steered by servo-driven brake lines toward a GPS waypoint. Brings payloads back to the pad instead of a farmer\'s field miles downrange.',
      requires: ['dual-deploy-recovery', 'gps-tracking', 'flight-computers'],
      tags: ['parafoil', 'guided', 'gps']
    },
    {
      id: 'rocket-launched-glider',
      title: 'Rocket-Launched Glider',
      category: 'recovery',
      icon: '🛩️',
      description: 'A folding-wing glider boosted to apogee, then deployed to glide back under autopilot control. Blends rocketry with fixed-wing aerodynamics and UAV flight control.',
      requires: ['l2-rocketry', 'flight-computers', 'control-theory'],
      tags: ['glider', 'uav', 'boost-glide']
    },
    {
      id: 'supersonic-drogue',
      title: 'Supersonic Drogue Deployment',
      category: 'recovery',
      icon: '🎈',
      description: 'Ballutes or reinforced drogues rated for deployment above Mach 1 at high altitude. Needed when apogee is so high that vehicles reaccelerate past the speed of sound on descent.',
      requires: ['dual-deploy-recovery', 'transonic-aerodynamics', 'l3-rocketry'],
      tags: ['ballute', 'drogue', 'high-altitude']
    },
    {
      id: 'co2-ejection-system',
      title: 'CO2 Ejection Systems',
      category: 'recovery',
      icon: '🧴',
      description: 'Puncture-actuated CO2 cartridges (e.g. Tinder Rocketry Peregrine/Raptor systems, fired by a small e-match charge) pressurize the recovery bay where black powder burns poorly in thin, cold air. Common practice above roughly 25,000–30,000 ft; cartridges must be ground-tested and kept warm enough to vent fully.',
      requires: ['ejection-charges', 'dual-deploy-recovery'],
      tags: ['co2', 'ejection', 'high-altitude']
    },
    {
      id: 'drogueless-booster-recovery',
      title: 'Drogueless Booster Recovery',
      category: 'recovery',
      icon: '🍂',
      description: 'Recover spent boosters by stable tumble or horizontal-spin descent with a single late main deployment, saving drogue mass and avoiding tangles at staging. Requires tumble-rate analysis and robust main-deploy logic.',
      requires: ['two-stage-rocketry', 'dual-deploy-recovery'],
      tags: ['booster', 'tumble', 'staging']
    },

    /* ---------------- Manufacturing ---------------- */
    {
      id: 'cnc-filament-winder-build',
      title: 'Build a CNC Filament Winder',
      category: 'manufacturing',
      icon: '⚙️',
      description: 'Design and build a multi-axis winding machine with stepper-driven mandrel and carriage, plus G-code pattern generation. Gives in-house control over every composite tube and vessel.',
      requires: ['cnc-machining', 'embedded-programming', 'composite-layup'],
      tags: ['machine-building', 'winding', 'cnc']
    },
    {
      id: 'tig-welding-aluminum',
      title: 'TIG Welding Aluminum Tanks',
      category: 'manufacturing',
      icon: '🔦',
      description: 'AC TIG weld 6061 domes and barrels into propellant tanks with qualified procedures, then X-ray or dye-penetrant inspect. Welding anneals the heat-affected zone (6061-T6 drops to roughly O/T4 strength), so either re-heat-treat or design to welded allowables; unlocks larger custom tanks than COTS cylinders.',
      requires: ['pressure-vessel-design', 'manual-machining', 'hydrostatic-proof-testing'],
      tags: ['welding', 'tanks', 'aluminum']
    },
    {
      id: 'nondestructive-inspection',
      title: 'Non-Destructive Inspection',
      category: 'manufacturing',
      icon: '🔍',
      description: 'Dye penetrant, ultrasonic and CT/X-ray inspection of welds, castings and printed parts. Finds voids and cracks in grains, tanks and chambers before they find you.',
      requires: ['materials-science', 'launch-ops-safety'],
      tags: ['ndi', 'inspection', 'quality']
    },

    /* ---------------- Testing & Ground Systems ---------------- */
    {
      id: 'hot-fire-abort-system',
      title: 'Automated Hot-Fire Abort System',
      category: 'testing',
      icon: '🚨',
      description: 'Automated redlines on chamber pressure, temperatures and valve states that trigger a safe shutdown sequence within milliseconds. Paired with a hardware E-stop independent of software.',
      requires: ['liquid-hot-fire', 'embedded-programming'],
      tags: ['abort', 'redlines', 'safety']
    },
    {
      id: 'vertical-tvc-test-stand',
      title: 'Vertical TVC Test Stand',
      category: 'testing',
      icon: '🧲',
      description: 'A multi-axis load-cell stand that measures side forces while a gimbaled motor fires. Characterizes actuator response and validates the TVC control loop on the ground.',
      requires: ['thrust-vector-control', 'test-stand', 'data-acquisition'],
      tags: ['tvc', 'load-cell', 'test-stand']
    },
    {
      id: 'avionics-vibration-testing',
      title: 'Avionics Bay Vibration Testing',
      category: 'testing',
      icon: '📳',
      description: 'Shake-table random-vibration and shock tests of the populated avionics bay to flight-level spectra. Catches cracked solder joints, loose connectors and brown-outs before motor burn does.',
      requires: ['flight-computers', 'soldering-harnessing', 'data-acquisition'],
      tags: ['vibration', 'qualification', 'shake-table']
    },
    {
      id: 'ground-vibration-testing',
      title: 'Fin Ground Vibration Testing',
      category: 'testing',
      icon: '🪽',
      description: 'Measure fin natural frequencies and mode shapes with accelerometers and an impact hammer, then feed them back into the flutter model. Turns the NACA flutter estimate into a validated margin.',
      requires: ['fin-flutter-analysis', 'fea-analysis', 'data-acquisition'],
      tags: ['modal-testing', 'flutter', 'fins']
    },

    /* ---------------- Vehicles & Milestones ---------------- */
    {
      id: 'propulsive-landing-hop',
      title: 'Propulsive Landing Hop',
      category: 'vehicles',
      icon: '🦘',
      description: 'A tethered then free-flying vehicle that lifts off, hovers and lands on its own engine using throttle and TVC. The amateur grasshopper milestone.',
      requires: ['deep-throttling-engine', 'thrust-vector-control', 'model-predictive-guidance'],
      tags: ['vtvl', 'landing', 'hover']
    },
    {
      id: 'high-altitude-balloon',
      title: 'High-Altitude Balloon Flight',
      category: 'vehicles',
      icon: '🎈',
      description: 'A latex weather balloon carrying a tracked payload to 30+ km, flown within FAA Part 101 Subpart D unmanned-free-balloon limits (light payloads under ~6 lb total are exempt from most rules) and recovered by parachute after burst. Great near-space test bed for avionics in cold and near-vacuum.',
      requires: ['gps-tracking', 'telemetry-radio'],
      tags: ['hab', 'near-space', 'balloon']
    },
    {
      id: 'rockoon',
      title: 'Rockoon',
      category: 'vehicles',
      icon: '🎆',
      description: 'A rocket lifted by balloon above most of the atmosphere and ignited remotely at altitude. Drastically reduces drag losses, but demands remote ignition, attitude knowledge and serious range coordination.',
      requires: ['high-altitude-balloon', 'l3-rocketry', 'launch-ops-safety'],
      tags: ['rockoon', 'balloon', 'exotic']
    },
    {
      id: 'cubesat-deployment',
      title: 'CubeSat-Format Payload Deployment',
      category: 'vehicles',
      icon: '📦',
      description: 'Eject a 1U–3U CubeSat-form-factor payload from a spring-loaded dispenser at apogee, then recover it independently. Practices the deployer and separation design used on orbital launchers.',
      requires: ['l2-rocketry', 'dual-deploy-recovery', 'cad-design'],
      tags: ['cubesat', 'payload', 'deployment']
    },
    {
      id: 'sounding-rocket-science-payload',
      title: 'Sounding-Rocket Science Payload',
      category: 'vehicles',
      icon: '🔭',
      description: 'Fly a real experiment — microgravity, atmospheric sampling, radiation or ionospheric measurements — with payload integration, environmental qualification and data recovery as the mission goal.',
      requires: ['l3-rocketry', 'data-acquisition', 'avionics-vibration-testing'],
      tags: ['science', 'payload', 'microgravity']
    },
    {
      id: 'hybrid-rocket-flight',
      title: 'Hybrid Rocket Flight',
      category: 'vehicles',
      icon: '🌠',
      description: 'Fly a vehicle powered by your own N2O hybrid motor (a Tripoli EX motor, so L2+), with a remote fill/vent system and a static-fire-validated thrust model. A practical and comparatively safe path to SRAD propulsion flights.',
      requires: ['hybrid-motors', 'ground-support-equipment', 'l2-rocketry'],
      tags: ['hybrid', 'flight', 'milestone']
    },
    {
      id: 'minimum-diameter-rocket',
      title: 'Minimum-Diameter Rocket',
      category: 'vehicles',
      icon: '🪡',
      description: 'An airframe whose inside diameter is the motor itself — no centering rings — for maximum speed and altitude per N·s. Demands surface-mounted tip-to-tip composite fins, a robust forward/aft motor retention scheme and serious flutter and heating margins.',
      requires: ['composite-airframes', 'motor-retention', 'supersonic-flight'],
      tags: ['min-diameter', 'altitude', 'performance']
    },
    {
      id: 'motor-clustering-airstarts',
      title: 'Motor Clustering & Air-Starts',
      category: 'propulsion',
      icon: '🎆',
      description: 'Igniting several motors together on the pad (high-current igniters, ganged relays, a ground-lit core) or air-starting outboard motors in flight from a flight computer with tilt lockouts. A failed light means asymmetric thrust, so plan for it in simulation and only air-start after a confirmed-good core burn.',
      requires: ['igniters', 'motor-retention', 'pyro-channels', 'l2-rocketry'],
      tags: ['cluster', 'airstart', 'ignition']
    },
    {
      id: 'amateur-radio-license',
      title: 'Amateur Radio License',
      category: 'avionics',
      icon: '🎙️',
      description: 'Pass the FCC Technician exam (35 questions) to legally transmit on the 70 cm and 33 cm amateur bands at higher power, as many GPS trackers and telemetry radios require. You must identify with your call sign, and amateur rules prohibit encrypted traffic.',
      requires: ['rf-fundamentals'],
      tags: ['ham-radio', 'fcc', 'technician']
    },
    {
      id: 'class-3-flight-authorization',
      title: 'Class 3 Flight Authorization',
      category: 'testing',
      icon: '📑',
      description: 'FAA Part 101 Class 3 (advanced high-power, above 40,960 N·s total impulse) flights need a detailed waiver application: dispersion and maximum-range analysis, stability, system descriptions and a flight safety plan, typically coordinated with the FAA Office of Commercial Space Transportation. Beyond 200,000 lbf·s or 150 km a launch is no longer "amateur" and needs a Part 450 license.',
      requires: ['faa-waivers-airspace', 'monte-carlo-dispersion', 'l3-rocketry'],
      tags: ['faa', 'class-3', 'range-safety']
    },

    /* ================= Novel mediums & advanced techniques ================= */

    /* ---------------- Propulsion ---------------- */
    {
      id: 'rotating-detonation-engine',
      title: 'Rotating Detonation Engine',
      category: 'propulsion',
      icon: '🌀',
      description: 'An annular combustor in which one or more detonation waves spin continuously around the channel at roughly 1.5–2 km/s, promising pressure gain over ordinary deflagration. Usually run on gaseous H2 or CH4 with O2 or air; amateur work centres on counting waves with >100 kHz pressure sensors or high-speed video, and on surviving extreme local heat flux with short, heat-sink run durations.',
      requires: ['combustion-instability-analysis', 'cfd-analysis', 'compressible-flow'],
      tags: ['rde', 'detonation', 'exotic', 'novel-medium']
    },
    {
      id: 'htp-monoprop-thruster',
      title: 'Hydrogen Peroxide Monoprop Thruster',
      category: 'propulsion',
      icon: '🧪',
      description: 'High-test peroxide (85–98%) decomposed over a silver-screen or doped catalyst bed into 600–950 °C steam and oxygen, giving roughly 120–160 s Isp with no ignition system — the Bell Rocket Belt principle. Wetted parts must be passivated aluminium, 316 stainless or PTFE and kept scrupulously clean: contamination triggers runaway decomposition, so store vented and keep plenty of water on hand for spills.',
      requires: ['fluid-systems', 'propellant-chemistry', 'static-fire-testing'],
      tags: ['htp', 'monopropellant', 'catalyst', 'novel-medium']
    },
    {
      id: 'nitrous-liquid-bipropellant',
      title: 'Nitrous / Alcohol Liquid Engine',
      category: 'propulsion',
      icon: '🧯',
      description: 'A liquid engine burning self-pressurizing N2O with ethanol or IPA, popular with university teams because nitrous needs no cryogenic handling or separate oxidizer pressurant. Two-phase flashing makes injector discharge coefficients hard to predict, so size orifices from cold flows with real nitrous, and guard against N2O decomposition from adiabatic compression, contamination and heated lines.',
      requires: ['nitrous-self-pressurization-modeling', 'liquid-rocketry', 'cold-flow-testing'],
      tags: ['nitrous', 'ethanol', 'ipa', 'self-pressurizing']
    },
    {
      id: 'lox-kerosene-engine',
      title: 'LOX / Kerosene Engine',
      category: 'propulsion',
      icon: '⛽',
      description: 'LOX with RP-1 or Jet-A offers high density-Isp (about 280–300 s at sea level on optimised engines) in storable-fuel tanks, typically run fuel-rich around O/F 2.2–2.6. Kerosene cokes and leaves deposits in hot regen passages, so keep coolant-side wall temperatures low (roughly under 300 °C) and plan for soot, hard-start risk and a reliable ignition source such as a torch igniter.',
      requires: ['lox-ethanol-engine', 'combustion-instability-analysis'],
      tags: ['kerolox', 'rp-1', 'cryogenic', 'coking']
    },
    {
      id: 'printed-hybrid-fuel-grains',
      title: '3D-Printed Hybrid Fuel Grains',
      category: 'propulsion',
      icon: '🧩',
      description: 'ABS, PLA or nylon hybrid fuel grains printed with helical, star or multi-port geometries that raise regression rate and mixing beyond what casting allows (research on helical ports has reported 2–3× straight-port regression). ABS/N2O is well documented; check print voids and layer adhesion, and watch for the melt layer sloughing unburned chunks into the nozzle.',
      requires: ['hybrid-motors', '3d-printing', 'static-fire-testing'],
      tags: ['hybrid', 'additive', 'abs', 'novel-medium']
    },
    {
      id: 'torch-igniter',
      title: 'Augmented Spark (Torch) Igniter',
      category: 'propulsion',
      icon: '✴️',
      description: 'A spark plug lights a small gaseous-oxygen/fuel pre-chamber (e.g. GOX/ethanol or GOX/methane) whose hot jet lights the main chamber, allowing restarts and fast test-day turnaround without pyrotechnics. Confirm the torch is lit (thermocouple or photodiode) before main valves open — pooled propellant from a late light causes hard starts.',
      requires: ['igniters', 'injector-design', 'ground-support-equipment'],
      tags: ['ignition', 'restart', 'liquid']
    },
    {
      id: 'jet-vane-tvc',
      title: 'Jet Vane Thrust Vectoring',
      category: 'propulsion',
      icon: '🪶',
      description: 'Heat-resistant vanes (graphite, tungsten/molybdenum or carbon-carbon) sit in the exhaust plume and deflect it for pitch, yaw and roll, as on the V-2. Works with fixed solid motors and gives roll authority a single gimbal cannot, at the cost of a few percent thrust loss and vane erosion that must be characterised on a static fire.',
      requires: ['thrust-vector-control', 'graphite-throat-inserts'],
      tags: ['tvc', 'jet-vanes', 'roll-control']
    },
    {
      id: 'liquid-injection-tvc',
      title: 'Liquid Injection TVC',
      category: 'propulsion',
      icon: '💉',
      description: 'Secondary-injection thrust vectoring: fluid injected through the diverging nozzle wall raises an oblique shock that turns the main flow, as on the Titan III solid boosters (N2O4) and the Minuteman II second stage. No moving nozzle parts, but side force per unit of injectant is modest and valves must be fast enough for the control loop.',
      requires: ['thrust-vector-control', 'compressible-flow', 'fluid-systems'],
      tags: ['tvc', 'litvc', 'shock']
    },
    {
      id: 'bang-bang-pressurization',
      title: 'Electronic Bang-Bang Pressurization',
      category: 'propulsion',
      icon: '🔁',
      description: 'Solenoid valves pulse pressurant from a high-pressure bottle into a propellant tank to hold a set point, replacing a heavy mechanical regulator. Needs fast pressure transducers, tuned hysteresis, a fail-safe vent path and an ullage thermodynamics model so start transients do not overshoot.',
      requires: ['pressure-fed-systems', 'control-theory', 'embedded-programming'],
      tags: ['pressurization', 'solenoid', 'control']
    },
    {
      id: 'solid-fuel-ramjet',
      title: 'Solid-Fuel Ramjet',
      category: 'propulsion',
      icon: '✈️',
      description: 'A rocket-boosted, air-breathing motor: inlet-compressed ram air burns a solid fuel grain (HTPB, PMMA, polyethylene) in a hybrid-like combustor, giving several times rocket Isp at Mach 2–4 because no oxidizer is carried. Needs a booster to reach takeover speed, inlet shock design to avoid unstart, a sudden-expansion step for flame holding, and connected-pipe tests with heated air.',
      requires: ['hybrid-motors', 'compressible-flow', 'transonic-aerodynamics'],
      tags: ['ramjet', 'air-breathing', 'exotic', 'novel-medium']
    },
    {
      id: 'electric-solid-propellant',
      title: 'Electrically Controlled Solid Propellant',
      category: 'propulsion',
      icon: '🔌',
      description: 'Experimental solid propellants (usually hydroxylammonium nitrate based) that burn only while current flows through them, so the motor can be throttled, extinguished and restarted. Still research-grade, with low-pressure operation and electrode erosion issues; work with small samples, remote operation and strict energetic-material handling.',
      requires: ['propellant-chemistry', 'static-fire-testing', 'electronics-pcb-design'],
      tags: ['electric-solid', 'han', 'restartable', 'novel-medium']
    },

    /* ---------------- Structures & Aerodynamics ---------------- */
    {
      id: 'separation-systems',
      title: 'Stage & Payload Separation Systems',
      category: 'structures',
      icon: '✂️',
      description: 'Trade pyro separation (black powder or pyro cutters: simple, but weak in thin air and shock-heavy) against mechanical releases such as servo latches, Marman-style band clamps, spring or pneumatic pushers and nichrome burn-wire releases. Ground-test under realistic preload with high-speed video, measure tip-off rates, and make sure no single failure leaves stages joined.',
      requires: ['interstages', 'pyro-channels', 'ejection-ground-testing'],
      tags: ['staging', 'separation', 'pyro', 'mechanisms']
    },
    {
      id: 'aerothermal-heating-analysis',
      title: 'Aerothermal Heating Analysis',
      category: 'aerodynamics',
      icon: '🌡️',
      description: 'Estimate stagnation-point and leading-edge heat flux (Sutton–Graves, Fay–Riddell) and the transient skin temperature through the whole flight profile. At Mach 3–5 low in the atmosphere, recovery temperatures reach several hundred °C — far beyond epoxy glass transition — so this analysis drives nose-tip, fin-edge and airframe material choices.',
      requires: ['transonic-aerodynamics', 'heat-transfer', 'trajectory-simulation'],
      tags: ['aeroheating', 'hypersonic', 'thermal']
    },

    /* ---------------- Avionics & Software ---------------- */
    {
      id: 'lora-link-budget',
      title: 'LoRa Link Budget & Tuning',
      category: 'avionics',
      icon: '📡',
      description: 'Work out range before flight: transmit power plus antenna gains minus cable and path losses against receiver sensitivity, which LoRa trades via spreading factor and bandwidth (SF12/125 kHz reaches about −137 dBm at ~290 bit/s; SF7 gives ~5 kbit/s). Account for slant-range free-space loss, polarisation nulls as the rocket rolls, Fresnel clearance and regional ISM rules (915 MHz US, 868/433 MHz EU duty cycles).',
      requires: ['telemetry-radio', 'rf-fundamentals'],
      tags: ['lora', 'link-budget', 'rf', 'telemetry']
    },
    {
      id: 'aprs-tracking',
      title: 'APRS Tracking',
      category: 'avionics',
      icon: '🗺️',
      description: 'Amateur-radio position beacons on 144.390 MHz (North America) or 144.800 MHz (Europe), relayed by digipeaters and iGates to maps like aprs.fi — the standard tracker for high-altitude balloons. Requires a licence and callsign-SSID; at altitude use a minimal path (WIDE2-1 or none) so you do not flood the network.',
      requires: ['amateur-radio-license', 'gps-tracking'],
      tags: ['aprs', 'ham-radio', 'tracking']
    },
    {
      id: 'live-video-downlink',
      title: 'Live Video Downlink',
      category: 'avionics',
      icon: '📺',
      description: 'Stream onboard video via analog FPV (5.8 GHz, short range), digital FPV links, or amateur television on the 70 cm/23 cm bands for longer range (licence required). Place antennas clear of carbon fiber, use circular polarisation to tolerate roll, and always record onboard too, since links drop at range and during deployment.',
      requires: ['rf-fundamentals', 'telemetry-radio'],
      tags: ['video', 'fpv', 'atv', 'rf']
    },
    {
      id: 'flight-termination-system',
      title: 'Flight Termination System',
      category: 'avionics',
      icon: '🛑',
      description: 'A commandable or autonomous way to end a flight that leaves its safe corridor: thrust termination (closing valves or venting on liquids and hybrids), sustainer-ignition inhibit, or forced recovery deployment. Use independent power, a dedicated receiver and authenticated commands, and test the full chain including loss-of-signal behaviour; some ranges require one for high-altitude flights.',
      requires: ['redundant-avionics', 'telemetry-radio', 'launch-control-systems'],
      tags: ['fts', 'range-safety', 'abort']
    },
    {
      id: 'telemetry-dashboard',
      title: 'Ground-Station Telemetry Dashboard',
      category: 'software',
      icon: '🖥️',
      description: 'Mission-control software that parses the downlink (framed binary packets with CRC), plots altitude, velocity, GPS track and system health live, raises alarms and logs raw bytes for replay. Develop it against recorded or simulated packets, handle dropped and corrupt frames gracefully, and keep it readable on a sunlit laptop at the field.',
      requires: ['telemetry-radio', 'programming-basics'],
      tags: ['ground-station', 'dashboard', 'telemetry']
    },
    {
      id: 'spaceshot-trajectory-design',
      title: 'Spaceshot Mission Design',
      category: 'software',
      icon: '🌌',
      description: 'Plan a 100 km+ flight end to end: staging and coast timing, launch angle versus range footprint, Monte Carlo impact dispersion for every stage, exo-atmospheric attitude, re-entry heating and the high-altitude recovery sequence. Very few sites can contain the dispersion (e.g. Black Rock with FAA coordination), so the analysis decides where — and whether — you can fly.',
      requires: ['monte-carlo-dispersion', 'aerothermal-heating-analysis', 'class-3-flight-authorization'],
      tags: ['spaceshot', 'karman-line', 'dispersion', 'mission-design']
    },

    /* ---------------- Recovery ---------------- */
    {
      id: 'drone-payload-recovery',
      title: 'Deployable Drone Payload Recovery',
      category: 'recovery',
      icon: '🚁',
      description: 'A folding multirotor or fixed-wing UAV ejected near apogee that unfolds, stabilises and flies itself back to a landing point (ArduPilot or PX4 with drop/freefall launch logic). The hard parts are surviving ejection loads, arming motors only after safe separation, and satisfying both range rules and drone regulations such as FAA Part 107.',
      requires: ['flight-computers', 'control-theory', 'dual-deploy-recovery'],
      tags: ['uav', 'drone', 'payload', 'novel-medium']
    },
    {
      id: 'chute-release-line-cutter',
      title: 'Single-Deploy Line Cutters',
      category: 'recovery',
      icon: '🔪',
      description: 'Deploy the main at apogee but keep it bundled with a band and an altitude-triggered release (e.g. Jolly Logic Chute Release) or a pyro line cutter, getting dual-deploy-like drift reduction without a second bay or charge. Wrap the bundle carefully to avoid premature opening and ground-test the release trigger every season.',
      requires: ['parachute-sizing', 'shock-cords-harness', 'commercial-altimeters'],
      tags: ['line-cutter', 'chute-release', 'drift']
    },

    /* ---------------- Testing & Ground Systems ---------------- */
    {
      id: 'injector-spray-characterization',
      title: 'Injector Spray Characterisation',
      category: 'testing',
      icon: '🚿',
      description: 'Go beyond flow-rate checks: measure per-element mass distribution with a mechanical patternator, image jet impingement and sheet breakup with high-speed backlit video, and check doublet/triplet alignment and mixture-ratio uniformity. Mis-aimed or uneven elements cause streaking and local wall burn-through, so file each injector serial number with its data.',
      requires: ['cold-flow-testing', 'data-acquisition'],
      tags: ['injector', 'patternation', 'cold-flow']
    },
    {
      id: 'test-instrumentation-calibration',
      title: 'Instrumentation Calibration & Uncertainty',
      category: 'testing',
      icon: '⚖️',
      description: 'Calibrate load cells in place on the assembled stand with dead weights, check transducers against a reference gauge, verify thermocouple cold-junction compensation and time-align every DAQ channel. Propagate uncertainties into Isp and c* so test-to-test differences mean something, and recalibrate after any stand change.',
      requires: ['data-acquisition', 'test-stand'],
      tags: ['calibration', 'uncertainty', 'daq']
    },
    {
      id: 'thermal-vacuum-testing',
      title: 'Thermal-Vacuum Testing',
      category: 'testing',
      icon: '🧊',
      description: 'Cycle avionics and batteries through the cold (−50 °C or lower) and thin air (~1 kPa at 30 km) of near-space in a vacuum chamber or a freezer-plus-bell-jar rig. Exposes LiPo capacity loss, oscillator drift, outgassing and regulators that overheat once convective cooling disappears.',
      requires: ['flight-computers', 'data-acquisition'],
      tags: ['tvac', 'environmental', 'qualification']
    },
    {
      id: 'optical-tracking-camera',
      title: 'Long-Range Optical Tracking',
      category: 'testing',
      icon: '📹',
      description: 'A motorised pan-tilt mount with a telephoto camera, steered manually, from downlinked GPS or by computer-vision tracking, to film ascent, staging and deployment. The footage is invaluable for anomaly review; use high frame rates and short shutter times and calibrate the mount pointing before launch day.',
      requires: ['launch-site-ops', 'embedded-programming'],
      tags: ['tracking', 'video', 'range-ops']
    },

    /* ---------------- Vehicles & Milestones ---------------- */
    {
      id: 'water-rocket-education',
      title: 'Water & Air Rockets for Outreach',
      category: 'vehicles',
      icon: '💦',
      description: 'PET-bottle water rockets and compressed-air (stomp) rockets that teach thrust, mass ratio and stability in classrooms and outreach events. Keep 2 L bottles to modest pressures (typically 60–90 psi), retire scratched or heated bottles, launch from a remote-release pad and add a parachute as a recovery lesson.',
      requires: ['rocketry-fundamentals'],
      tags: ['education', 'water-rocket', 'outreach']
    },
    {
      id: 'cansat-payload',
      title: 'CanSat Payload',
      category: 'vehicles',
      icon: '🥫',
      description: 'A soda-can-sized satellite simulator (ESA rules: 66 mm × 115 mm, 300–350 g) released from a rocket or drone at a few hundred metres to ~1 km, descending under a sized parachute while logging and telemetering sensor data. Teaches mass and volume budgets, descent-rate design and primary-plus-secondary missions, as in the ESA and AAS/AIAA CanSat competitions.',
      requires: ['sensors-imu', 'embedded-programming', 'parachute-sizing', 'telemetry-radio'],
      tags: ['cansat', 'payload', 'education', 'competition']
    },
    {
      id: 'boosted-dart',
      title: 'Boosted Dart',
      category: 'vehicles',
      icon: '🗡️',
      description: 'An unpowered, slender sustainer that drag-separates from its booster at burnout and coasts far higher thanks to its high ballistic coefficient, as on the Super Loki meteorological rockets. Requires a clean drag-separation interface, dart stability at high Mach, aero-heating margins and a way to track and recover a tiny payload.',
      requires: ['two-stage-rocketry', 'supersonic-flight', 'aerothermal-heating-analysis'],
      tags: ['dart', 'staging', 'altitude']
    },
    {
      id: 'solid-motor-propulsive-landing',
      title: 'Solid-Motor Propulsive Landing',
      category: 'vehicles',
      icon: '🛬',
      description: 'Land on a non-throttleable solid motor, as pursued by BPS.space: the flight computer times ignition so burnout coincides with near-zero velocity at touchdown while TVC steers. Motor-to-motor impulse scatter and ignition delay dominate the error budget, so characterise both on a stand and fit legs that tolerate residual velocity.',
      requires: ['guided-rocket', 'vertical-tvc-test-stand', 'static-fire-testing'],
      tags: ['vtvl', 'landing', 'tvc', 'solid']
    },
    {
      id: 'spaceport-america-cup',
      title: 'Spaceport America Cup Entry',
      category: 'vehicles',
      icon: '🏆',
      description: 'Compete in ESRA\'s Spaceport America Cup in New Mexico, the largest intercollegiate rocket engineering competition, with 10,000 ft and 30,000 ft AGL target-apogee categories split by COTS or SRAD solid, hybrid and liquid propulsion. Scoring rewards apogee accuracy, technical reports, design reviews and safety, so it rehearses a full program life cycle.',
      requires: ['apogee-10k', 'launch-site-ops', 'post-flight-analysis'],
      tags: ['competition', 'esra', 'university']
    }
  ];
})(window.PSP);
