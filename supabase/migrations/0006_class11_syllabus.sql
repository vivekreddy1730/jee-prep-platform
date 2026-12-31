-- =============================================================================
-- 0006 Class 11 syllabus from JEE_2028_Class11_Timetable.xlsx
--   * chapter names from the "Chapter Completion Tracker" sheet (39 chapters)
--   * priority + planned hours from the "Time Budget & Priorities" sheet
--   * aliases so timetable rows ("Rotational Motion", "GOC") map to a chapter
-- Existing chapters are renamed in place (ids kept, so tagged questions stay linked);
-- chapters merged into one move their questions/topics first. Safe to re-run.
-- =============================================================================
do $$
declare
  v_phy uuid; v_che uuid; v_mat uuid;
  r record;
  v_old uuid; v_new uuid;
begin
  select id into v_phy from public.subjects where code = 'PHY';
  select id into v_che from public.subjects where code = 'CHE';
  select id into v_mat from public.subjects where code = 'MAT';
  if v_phy is null then
    insert into public.subjects (code, name, sort_order) values ('PHY', 'Physics', 1) returning id into v_phy;
  end if;
  if v_che is null then
    insert into public.subjects (code, name, sort_order) values ('CHE', 'Chemistry', 2) returning id into v_che;
  end if;
  if v_mat is null then
    insert into public.subjects (code, name, sort_order) values ('MAT', 'Mathematics', 3) returning id into v_mat;
  end if;

  -- 1) Merge chapters that the institute tracks as one (move references, then delete the old row).
  for r in select * from (values
      ('PHY', 'Motion in a Plane',              'Motion in a Straight Line'),
      ('PHY', 'Kinetic Theory of Gases',        'Thermodynamics'),
      ('CHE', 'p-Block Elements (Groups 13-14)', 'Hydrogen and s-Block Elements')
    ) as m(subj, old_name, into_name)
  loop
    select c.id into v_old from public.chapters c join public.subjects s on s.id = c.subject_id where s.code = r.subj and c.name = r.old_name;
    select c.id into v_new from public.chapters c join public.subjects s on s.id = c.subject_id where s.code = r.subj and c.name = r.into_name;
    if v_old is not null and v_new is not null then
      update public.questions set chapter_id = v_new where chapter_id = v_old;
      update public.topics t set chapter_id = v_new where t.chapter_id = v_old
        and not exists (select 1 from public.topics x where x.chapter_id = v_new and x.name = t.name);
      update public.questions q set topic_id = (select x.id from public.topics x join public.topics o on o.name = x.name where o.id = q.topic_id and x.chapter_id = v_new)
        where q.topic_id in (select id from public.topics where chapter_id = v_old);
      delete from public.topics where chapter_id = v_old;
      delete from public.chapters where id = v_old;
    end if;
  end loop;

  -- 2) Rename existing chapters to the institute's names.
  for r in select * from (values
      ('PHY', 'Units and Measurements',                   'Units, Dimensions & Measurements'),
      ('PHY', 'Motion in a Straight Line',                'Motion in 1D & 2D Kinematics'),
      ('PHY', 'Laws of Motion',                           'Laws of Motion & Friction'),
      ('PHY', 'System of Particles and Rotational Motion','System of Particles & Rotational Motion'),
      ('PHY', 'Thermal Properties of Matter',             'Thermal Properties & Heat Transfer'),
      ('PHY', 'Thermodynamics',                           'Thermodynamics & KTG'),
      ('PHY', 'Oscillations',                             'Oscillations (Simple Harmonic Motion)'),
      ('PHY', 'Waves',                                    'Waves & Sound'),
      ('CHE', 'Some Basic Concepts of Chemistry',         'Mole Concept & Stoichiometry'),
      ('CHE', 'Structure of Atom',                        'Structure of Atom (Quantum Mechanical)'),
      ('CHE', 'Classification of Elements and Periodicity','Classification of Elements & Periodicity'),
      ('CHE', 'Chemical Bonding and Molecular Structure', 'Chemical Bonding & Molecular Structure'),
      ('CHE', 'States of Matter',                         'States of Matter (Real Gases)'),
      ('CHE', 'Chemical Thermodynamics',                  'Chemical Thermodynamics & Thermochemistry'),
      ('CHE', 'Equilibrium',                              'Chemical & Ionic Equilibrium'),
      ('CHE', 'Hydrogen and s-Block Elements',            'Inorganic Blocks (s-Block & p-Block 13-14)'),
      ('CHE', 'General Organic Chemistry',                'General Organic Chemistry (GOC)'),
      ('CHE', 'Hydrocarbons',                             'Hydrocarbons (Alkanes, Alkenes, Alkynes, Benzene)'),
      ('MAT', 'Sets',                                     'Basic Mathematics, Sets & Relations'),
      ('MAT', 'Relations and Functions',                  'Functions (Injectivity, Surjectivity, Inverse)'),
      ('MAT', 'Trigonometric Functions',                  'Trigonometric Functions & Equations'),
      ('MAT', 'Straight Lines',                           'Straight Lines & Pair of Lines'),
      ('MAT', 'Conic Sections',                           'Circles & Family of Circles'),
      ('MAT', 'Quadratic Equations',                      'Quadratic Equations & Inequalities'),
      ('MAT', 'Limits and Derivatives',                   'Limits and Derivatives (Intro)')
    ) as m(subj, old_name, new_name)
  loop
    update public.chapters c set name = r.new_name
      from public.subjects s
      where s.id = c.subject_id and s.code = r.subj and c.name = r.old_name
        and not exists (select 1 from public.chapters x where x.subject_id = c.subject_id and x.name = r.new_name);
  end loop;

  -- 3) Upsert the full list with order, weightage, priority, planned hours and aliases.
  for r in select * from (values
      -- subject, name, sort, weightage, priority, hours, aliases
      ('PHY', 'Units, Dimensions & Measurements',            1, 'Low',    'Must',    4.0, array['Units and Measurements','Units & Dimensions','Dimensions','Units']),
      ('PHY', 'Motion in 1D & 2D Kinematics',                2, 'Medium', 'Must',    4.0, array['Kinematics','Motion in a Straight Line','Motion in a Plane','1D Motion','Projectile']),
      ('PHY', 'Laws of Motion & Friction',                   3, 'High',   'Must',    4.0, array['Laws of Motion','NLM','Friction']),
      ('PHY', 'Work, Power and Energy',                      4, 'High',   'Must',   18.0, array['WPE','Work Energy','Work, Energy and Power']),
      ('PHY', 'System of Particles & Rotational Motion',     5, 'High',   'Must',   24.0, array['Rotational Motion','Rotation','System of Particles','COM','Centre of Mass']),
      ('PHY', 'Gravitation',                                 6, 'Medium', 'Must',   10.5, array['Gravity']),
      ('PHY', 'Mechanical Properties of Solids',             7, 'Low',    'Should',  5.0, array['Solids','Elasticity']),
      ('PHY', 'Mechanical Properties of Fluids',             8, 'Medium', 'Must',   13.5, array['Fluids','Fluid Mechanics','Hydrostatics']),
      ('PHY', 'Thermal Properties & Heat Transfer',          9, 'Medium', 'Must',    8.0, array['Thermal Properties of Matter','Thermal Physics','Heat Transfer','Calorimetry']),
      ('PHY', 'Thermodynamics & KTG',                       10, 'High',   'Must',    8.5, array['Thermodynamics','KTG','Kinetic Theory of Gases','Kinetic Theory']),
      ('PHY', 'Oscillations (Simple Harmonic Motion)',      11, 'Medium', 'Must',   12.0, array['Oscillations','SHM','Simple Harmonic Motion']),
      ('PHY', 'Waves & Sound',                              12, 'Medium', 'Must',   12.0, array['Waves','Sound','Doppler']),
      ('CHE', 'Mole Concept & Stoichiometry',                1, 'Medium', 'Must',    6.0, array['Mole Concept','Some Basic Concepts of Chemistry','Stoichiometry']),
      ('CHE', 'Structure of Atom (Quantum Mechanical)',      2, 'High',   'Must',   13.5, array['Structure of Atom','Quantum Atom','Atomic Structure']),
      ('CHE', 'Classification of Elements & Periodicity',    3, 'Medium', 'Must',    6.0, array['Classification of Elements','Periodicity','Periodic Table','Periodic Properties']),
      ('CHE', 'Chemical Bonding & Molecular Structure',      4, 'High',   'Must',   18.0, array['Chemical Bonding','Bonding','VSEPR','MOT']),
      ('CHE', 'States of Matter (Real Gases)',               5, 'Low',    'Stretch', 4.5, array['States of Matter','Gaseous State','Real Gases']),
      ('CHE', 'Chemical Thermodynamics & Thermochemistry',   6, 'High',   'Must',   14.0, array['Chemical Thermodynamics','Thermochemistry','Thermodynamics']),
      ('CHE', 'Chemical & Ionic Equilibrium',                7, 'High',   'Must',   16.5, array['Equilibrium','Ionic Equilibrium','Chemical Equilibrium']),
      ('CHE', 'Redox Reactions',                             8, 'Low',    'Should',  4.5, array['Redox']),
      ('CHE', 'Inorganic Blocks (s-Block & p-Block 13-14)',  9, 'Medium', 'Should',  9.0, array['Inorganic Blocks','s-Block','p-Block','Hydrogen','Hydrogen and s-Block Elements']),
      ('CHE', 'General Organic Chemistry (GOC)',            10, 'High',   'Must',   18.0, array['GOC','General Organic Chemistry','Organic Basics']),
      ('CHE', 'Hydrocarbons (Alkanes, Alkenes, Alkynes, Benzene)', 11, 'High', 'Must', 15.0, array['Hydrocarbons','Alkanes','Alkenes','Alkynes','Aromatic']),
      ('MAT', 'Basic Mathematics, Sets & Relations',         1, 'Low',    'Should',  2.5, array['Sets','Basic Math','Basic Mathematics','Relations','Sets & Relations']),
      ('MAT', 'Functions (Injectivity, Surjectivity, Inverse)', 2, 'High', 'Must',    9.0, array['Functions','Relations and Functions','Relations & Functions']),
      ('MAT', 'Trigonometric Functions & Equations',         3, 'High',   'Must',   13.5, array['Trigonometry','Trigonometric Functions','Trig','Trigonometric Equations']),
      ('MAT', 'Inverse Trigonometric Functions',             4, 'Medium', 'Must',    null, array['Inverse Trig','ITF','Inverse Trigonometry']),
      ('MAT', 'Straight Lines & Pair of Lines',              5, 'High',   'Must',    4.0, array['Straight Lines','Straight Line','Pair of Lines']),
      ('MAT', 'Circles & Family of Circles',                 6, 'High',   'Must',    4.0, array['Circles','Circle','Conic Sections']),
      ('MAT', 'Parabola',                                    7, 'High',   'Must',    3.5, array['Parabolas']),
      ('MAT', 'Ellipse',                                     8, 'High',   'Must',    3.5, array['Ellipses']),
      ('MAT', 'Hyperbola',                                   9, 'Medium', 'Must',    7.5, array['Hyperbolas']),
      ('MAT', 'Complex Numbers',                            10, 'High',   'Must',   12.0, array['Complex','Complex Number']),
      ('MAT', 'Quadratic Equations & Inequalities',         11, 'Medium', 'Must',    7.5, array['Quadratic Equations','Quadratics','Inequalities']),
      ('MAT', 'Sequences and Series',                       12, 'Medium', 'Must',    9.0, array['Sequences & Series','Progressions','AP GP']),
      ('MAT', 'Permutations and Combinations',              13, 'High',   'Must',   12.0, array['Permutations & Combinations','P&C','PnC']),
      ('MAT', 'Binomial Theorem',                           14, 'Medium', 'Should',  7.5, array['Binomial']),
      ('MAT', 'Limits and Derivatives (Intro)',             15, 'Medium', 'Should',  9.0, array['Limits and Derivatives','Limits','Derivatives']),
      ('MAT', 'Statistics',                                 16, 'Low',    'Should',  2.0, array['Stats'])
    ) as c(subj, name, sort, weight, prio, hours, aliases)
  loop
    insert into public.chapters (subject_id, name, class_level, weightage, sort_order, priority, planned_hours, aliases)
    values (case r.subj when 'PHY' then v_phy when 'CHE' then v_che else v_mat end, r.name, '11', r.weight, r.sort, r.prio, r.hours, r.aliases)
    on conflict (subject_id, name) do update
      set class_level = excluded.class_level, weightage = excluded.weightage, sort_order = excluded.sort_order,
          priority = excluded.priority, planned_hours = excluded.planned_hours, aliases = excluded.aliases;
  end loop;

  -- 4) Standard topics per chapter (faculty can add more under Admin → Syllabus).
  for r in select * from (values
      ('Units, Dimensions & Measurements', array['SI Units','Dimensional Analysis','Significant Figures','Errors in Measurement','Vernier and Screw Gauge']),
      ('Motion in 1D & 2D Kinematics', array['Equations of Motion','Motion Graphs','Relative Velocity','Projectile Motion','Circular Motion Kinematics']),
      ('Laws of Motion & Friction', array['Newton''s Laws','Free Body Diagrams','Friction','Constraint Motion and Pulleys','Dynamics of Circular Motion']),
      ('Work, Power and Energy', array['Work-Energy Theorem','Potential Energy and Conservative Forces','Power','Spring Force and Elastic PE','Collisions','Vertical Circular Motion']),
      ('System of Particles & Rotational Motion', array['Centre of Mass','Moment of Inertia','Torque and Angular Momentum','Rolling Motion','Conservation of Angular Momentum']),
      ('Gravitation', array['Kepler''s Laws','Gravitational Field and Potential','Variation of g','Orbital and Escape Velocity','Satellites']),
      ('Mechanical Properties of Solids', array['Stress and Strain','Young''s Modulus','Bulk and Shear Modulus','Elastic Potential Energy']),
      ('Mechanical Properties of Fluids', array['Pressure and Pascal''s Law','Buoyancy','Bernoulli''s Theorem','Viscosity','Surface Tension']),
      ('Thermal Properties & Heat Transfer', array['Thermal Expansion','Calorimetry','Conduction','Convection and Radiation','Newton''s Law of Cooling']),
      ('Thermodynamics & KTG', array['First Law of Thermodynamics','Thermodynamic Processes','Second Law and Heat Engines','Kinetic Theory of Gases','Degrees of Freedom']),
      ('Oscillations (Simple Harmonic Motion)', array['SHM Equations','Energy in SHM','Spring-Mass Systems','Simple Pendulum','Damped and Forced Oscillations']),
      ('Waves & Sound', array['Wave Equation','Speed of Waves','Superposition and Standing Waves','Beats','Doppler Effect']),
      ('Mole Concept & Stoichiometry', array['Mole and Molar Mass','Concentration Terms','Stoichiometry','Limiting Reagent','Empirical and Molecular Formula']),
      ('Structure of Atom (Quantum Mechanical)', array['Bohr Model','Dual Nature and de Broglie','Heisenberg Uncertainty','Quantum Numbers','Electronic Configuration']),
      ('Classification of Elements & Periodicity', array['Modern Periodic Law','Atomic and Ionic Radii','Ionisation Enthalpy','Electron Gain Enthalpy','Electronegativity']),
      ('Chemical Bonding & Molecular Structure', array['Ionic and Covalent Bonds','VSEPR Theory','Hybridisation','Molecular Orbital Theory','Hydrogen Bonding']),
      ('States of Matter (Real Gases)', array['Gas Laws','Ideal Gas Equation','Real Gases and van der Waals','Kinetic Molecular Theory','Liquefaction']),
      ('Chemical Thermodynamics & Thermochemistry', array['First Law and Enthalpy','Hess''s Law','Entropy','Gibbs Energy and Spontaneity','Bond Enthalpy']),
      ('Chemical & Ionic Equilibrium', array['Law of Mass Action','Le Chatelier''s Principle','pH and Ionisation','Buffer Solutions','Solubility Product']),
      ('Redox Reactions', array['Oxidation Number','Balancing Redox Equations','Equivalent Weight','Redox Titrations']),
      ('Inorganic Blocks (s-Block & p-Block 13-14)', array['Hydrogen','Alkali Metals','Alkaline Earth Metals','Group 13 Elements','Group 14 Elements']),
      ('General Organic Chemistry (GOC)', array['IUPAC Nomenclature','Isomerism','Inductive and Resonance Effects','Reaction Intermediates','Acidity and Basicity']),
      ('Hydrocarbons (Alkanes, Alkenes, Alkynes, Benzene)', array['Alkanes','Alkenes','Alkynes','Aromatic Hydrocarbons','Conformations']),
      ('Basic Mathematics, Sets & Relations', array['Sets and Venn Diagrams','Types of Relations','Inequalities and Modulus','Logarithms']),
      ('Functions (Injectivity, Surjectivity, Inverse)', array['Domain and Range','One-one and Onto','Composition of Functions','Inverse of a Function','Graphs of Functions']),
      ('Trigonometric Functions & Equations', array['Compound Angles','Multiple and Sub-multiple Angles','Trigonometric Equations','Properties of Triangles','Maximum and Minimum Values']),
      ('Inverse Trigonometric Functions', array['Principal Values','Properties of ITF','ITF Equations']),
      ('Straight Lines & Pair of Lines', array['Forms of a Line','Distance and Angle Formulas','Family of Lines','Pair of Straight Lines']),
      ('Circles & Family of Circles', array['Equation of a Circle','Tangents and Normals','Chord of Contact','Family of Circles']),
      ('Parabola', array['Standard Parabola','Tangents and Normals to Parabola','Focal Chord']),
      ('Ellipse', array['Standard Ellipse','Tangents and Normals to Ellipse','Auxiliary Circle']),
      ('Hyperbola', array['Standard Hyperbola','Asymptotes','Rectangular Hyperbola']),
      ('Complex Numbers', array['Algebra of Complex Numbers','Modulus and Argument','Polar and Euler Form','Cube Roots of Unity','Geometry of Complex Numbers']),
      ('Quadratic Equations & Inequalities', array['Nature of Roots','Relation Between Roots and Coefficients','Location of Roots','Quadratic Inequalities']),
      ('Sequences and Series', array['Arithmetic Progression','Geometric Progression','AM-GM Inequality','Special Series']),
      ('Permutations and Combinations', array['Fundamental Principle of Counting','Permutations','Combinations','Distribution and Grouping']),
      ('Binomial Theorem', array['General Term','Middle Term','Binomial Coefficients','Remainder Problems']),
      ('Limits and Derivatives (Intro)', array['Limits','Standard Limits','Derivatives from First Principles','Rules of Differentiation']),
      ('Statistics', array['Mean and Median','Variance and Standard Deviation','Mean Deviation'])
    ) as t(chapter, topics)
  loop
    insert into public.topics (chapter_id, name, sort_order)
    select c.id, x.name, x.ord
    from public.chapters c, unnest(r.topics) with ordinality as x(name, ord)
    where c.name = r.chapter
    on conflict (chapter_id, name) do nothing;
  end loop;
end $$;
