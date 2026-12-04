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
    }
  ];
})(window.PSP);
