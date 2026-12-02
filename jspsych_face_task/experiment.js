// Old/New Face Recognition Task -- jsPsych (online) version
// Neutral (N) vs Smiling (HO) is set by the link:  index.html?cond=N  or  ?cond=HO
// (if cond is missing, one is picked at random and logged as condition_source = "random").
// SONA: index.html?sona_id=%SURVEY_CODE%&cond=N
// Differences from the PsychoPy lab version: NO practice round, participants are NOT told about the
// test phase in advance, and a short preview of 4 faces (no response) shows them what to expect.

(async function () {
  const EXPERIMENT_VERSION_BASE = 'web-1.0';
  const params = new URLSearchParams(window.location.search);
  const DEV = params.get('dev') === '1';          // dev=1 shrinks all durations x0.05 -- for TESTING ONLY
  const TIME_SCALE = DEV ? 0.05 : 1;
  const ms = (s) => Math.max(1, Math.round(s * 1000 * TIME_SCALE));

  // Final redirect to SONA (credit). With DataPipe on, this waits until the upload has finished.
  let finished = false;
  const goToSona = () => {
    finished = true;
    document.body.classList.remove('trial-cursor-hidden');
    if (CONFIG.SONA_COMPLETION_URL && !DEV) {
      const code = encodeURIComponent(jsPsych.data.get().values()[0]?.sona_id || '');
      window.location.href = CONFIG.SONA_COMPLETION_URL + code;
    }
  };
  // Builds a readable CSV for saving: one row per test trial, participant info repeated on each row.
  function tidyCSV(all) {
    const q = (v) => { v = v === undefined || v === null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const first = (k) => (all.find((v) => v[k] !== undefined && v[k] !== null && v[k] !== '') || {})[k];
    const sum = all.find((v) => v.phase === 'summary') || {};
    const learned = all.filter((v) => v.phase === 'learning').map((v) => v.face_id).join(' ');
    const person = {
      sona_id: first('sona_id'), condition: first('condition'), experiment_version: first('experiment_version'),
      dev_run: first('timing_scale') !== 1, age: first('age'), gender: first('gender'), race: first('race'),
    };
    const summ = {};
    ['hit_rate', 'miss_rate', 'false_alarm_rate', 'correct_rejection_rate', 'n_hits', 'n_misses', 'n_false_alarms', 'n_correct_rejections',
     'd_prime', 'criterion_c', 'criterion_c_prime', 'beta', 'ln_beta', 'a_prime', 'b_double_prime', 'overall_accuracy', 'excluded',
     'est_n_seen_correct', 'est_n_new_correct', 'est_hit_rate', 'est_correct_rejection_rate', 'n_window_blur', 'n_fullscreen_exit',
     'session_duration_min', 'browser', 'browser_version', 'os', 'screen_width', 'screen_height'].forEach((k) => { summ[k] = sum[k]; });
    const rows = all.filter((v) => v.phase === 'test').map((t) => ({
      ...person, trial_num: t.trial_num, face_id: t.face_id, face_sex: t.face_sex, image_filename: t.image_filename,
      ground_truth: t.ground_truth, response: t.response_label, outcome: t.sdt_outcome, correct: t.correct,
      reaction_time_s: t.reaction_time, ...summ, learning_order: learned,
    }));
    if (!rows.length) return all.length ? Object.keys(all[0]).join(',') : '';
    const cols = Object.keys(rows[0]);
    return [cols.join(','), ...rows.map((r) => cols.map((c) => q(r[c])).join(','))].join('\n');
  }

  const usePipe = !!CONFIG.PIPE_EXPERIMENT_ID;
  const fileId = (params.get('sona_id') || params.get('id') || 'nosona').replace(/[^A-Za-z0-9_-]/g, '') +
                 '_' + Math.random().toString(36).slice(2, 8);     // random suffix keeps filenames unique
  const jsPsych = initJsPsych({
    on_finish: () => { if (!usePipe) goToSona(); else document.body.classList.remove('trial-cursor-hidden'); },
    extensions: usePipe ? [{
      type: jsPsychExtensionPipe,
      params: {
        experiment_id: CONFIG.PIPE_EXPERIMENT_ID,
        filename: () => `${fileId}_${condition}_${stamp}.csv`,
        data_string: () => tidyCSV(jsPsych.data.get().values()),   // readable one-row-per-test-trial file
        done_message: CONFIG.SONA_COMPLETION_URL && !DEV
          ? '<p>Your data was saved. Returning you to SONA - please do not close this page.</p>'
          : '<p>Your data was saved. You may close this page.</p>',
        on_save: (result) => {
          if (!result.ok) { downloadCSV(); }          // local backup if the upload failed
          goToSona();
        },
      },
    }] : [],
  });
  window.addEventListener('beforeunload', (e) => { if (!finished) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- seed, condition, participant id from URL ----------
  const seed = Math.floor(Math.random() * 1000000);
  jsPsych.randomization.setSeed(seed);
  let condition = params.get('cond');
  let conditionSource = 'url';
  if (condition !== 'N' && condition !== 'HO') {
    condition = jsPsych.randomization.sampleWithoutReplacement(['N', 'HO'], 1)[0];
    conditionSource = 'random';
  }
  const version = `${EXPERIMENT_VERSION_BASE}-${condition}${DEV ? '-DEV' : ''}`;
  const sonaFromUrl = params.get('sona_id') || params.get('id') || '';
  const startTime = new Date();
  const stamp = startTime.toISOString().replace(/[:.]/g, '-');

  jsPsych.data.addProperties({
    condition, condition_source: conditionSource, experiment_version: version, random_seed: seed,
    timing_scale: TIME_SCALE, session_start_time: startTime.toISOString(), user_agent: navigator.userAgent,
  });

  // ---------- stimuli ----------
  let manifest;
  try {
    manifest = await (await fetch('stimuli_manifest.json')).json();
  } catch (err) {
    document.body.innerHTML = '<p style="padding:2em">Could not load the stimulus list (stimuli_manifest.json). ' +
      'If you opened this file directly, run a local web server instead (see README).</p>';
    return;
  }
  const img = (e) => e[condition];
  const shuffle = (a) => jsPsych.randomization.shuffle(a);

  const learningSet = shuffle(manifest.learning);
  const testList = shuffle([
    ...manifest.learning.map((e) => ({ ...e, ground_truth: 'old' })),
    ...manifest.test.map((e) => ({ ...e, ground_truth: 'new' })),
  ]);
  // preview: a few extra identities (never used again), balanced by sex when possible
  const pool = manifest.practice;
  const males = shuffle(pool.filter((e) => e.sex === 'M')), females = shuffle(pool.filter((e) => e.sex === 'F'));
  const half = Math.floor(CONFIG.N_PREVIEW_FACES / 2);
  let previewSet = [...males.slice(0, half), ...females.slice(0, half)];
  const leftover = shuffle(pool.filter((e) => !previewSet.includes(e)));
  previewSet = shuffle([...previewSet, ...leftover.slice(0, CONFIG.N_PREVIEW_FACES - previewSet.length)]);

  const nOld = manifest.learning.length, nNew = manifest.test.length;   // old / new faces in the test
  const nLearn = learningSet.length;
  const learnSec = CONFIG.LEARN_FIRST_CROSS + nLearn * CONFIG.LEARN_FACE + (nLearn - 1) * CONFIG.LEARN_CROSS;
  const learnMin = Math.max(1, Math.ceil(learnSec / 60));
  const faceSec = +CONFIG.LEARN_FACE;

  const imageHeight = () => Math.round(window.innerHeight * 0.5);   // 50% of window height, aspect kept
  const base = (name) => name.split('/').pop();

  // ---------- trial builders ----------
  const cross = (seconds, data) => ({
    type: jsPsychHtmlKeyboardResponse, stimulus: '<div class="cross">+</div>', choices: 'NO_KEYS',
    trial_duration: ms(seconds), data: { phase: 'fixation', ...data },
  });
  const learningFace = (e, phase, i, crossSec) => ({
    type: jsPsychImageKeyboardResponse, stimulus: img(e), choices: 'NO_KEYS', render_on_canvas: false,
    stimulus_height: imageHeight, stimulus_duration: ms(CONFIG.LEARN_FACE), trial_duration: ms(CONFIG.LEARN_FACE),
    data: { phase, trial_num: i + 1, face_id: e.id, face_sex: e.sex, image_filename: base(img(e)),
            exposure_duration: CONFIG.LEARN_FACE, preceding_cross_duration: crossSec },
  });
  const learningBlock = (set, phase) => set.flatMap((e, i) => {
    const c = i === 0 ? CONFIG.LEARN_FIRST_CROSS : CONFIG.LEARN_CROSS;
    return [cross(c, { phase_of_cross: phase, trial_num: i + 1 }), learningFace(e, phase, i, c)];
  });

  const outcome = (truth, resp) =>
    truth === 'old' ? (resp === 'old' ? 'hit' : 'miss') : (resp === 'old' ? 'false_alarm' : 'correct_rejection');
  const testBlock = testList.flatMap((e, i) => [
    cross(CONFIG.TEST_CROSS, { phase_of_cross: 'test', trial_num: i + 1 }),
    {
      type: jsPsychImageKeyboardResponse, stimulus: img(e), choices: ['l', 's'], render_on_canvas: false,
      stimulus_height: imageHeight,           // face stays until L or S is pressed
      data: { phase: 'test', trial_num: i + 1, face_id: e.id, face_sex: e.sex, image_filename: base(img(e)),
              ground_truth: e.ground_truth, preceding_cross_duration: CONFIG.TEST_CROSS },
      on_finish: (d) => {
        d.response_label = d.response === 'l' ? 'old' : 'new';
        d.correct = d.response_label === d.ground_truth;
        d.sdt_outcome = outcome(d.ground_truth, d.response_label);
        d.reaction_time = Math.round(d.rt) / 1000;       // seconds, from face onset
      },
    },
  ]);

  const page = (html, extra = {}) => ({
    type: jsPsychHtmlKeyboardResponse, stimulus: html, choices: [' '], ...extra,
  });

  // ---------- summary statistics (same definitions as the PsychoPy version) ----------
  function qnorm(p) {   // inverse normal CDF (Acklam's approximation, abs. error < 1.2e-9)
    const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
    const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
    const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    const pl = 0.02425, ph = 1 - pl; let q, r;
    if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
    if (p > ph) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
    q = p - 0.5; r = q * q;
    return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5]) * q / (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1);
  }
  function computeSummary() {
    const t = jsPsych.data.get().filter({ phase: 'test' }).values();
    const nOld = t.filter((x) => x.ground_truth === 'old').length;
    const nNew = t.filter((x) => x.ground_truth === 'new').length;
    const hits = t.filter((x) => x.sdt_outcome === 'hit').length;
    const fas = t.filter((x) => x.sdt_outcome === 'false_alarm').length;
    const hr = nOld ? hits / nOld : 0, far = nNew ? fas / nNew : 0;
    const adj = (r, n) => (r === 1 ? 1 - 0.5 / n : r === 0 ? 0.5 / n : r);     // 1/(2N) correction, used for every derived measure below
    const ok = nOld && nNew;
    const H = ok ? adj(hr, nOld) : NaN, F = ok ? adj(far, nNew) : NaN;
    const zH = ok ? qnorm(H) : NaN, zF = ok ? qnorm(F) : NaN;
    const dprime = ok ? zH - zF : '';
    const crit = ok ? -0.5 * (zH + zF) : '';                                  // criterion c (negative = liberal, says "old" more)
    const critPrime = ok && dprime !== 0 ? crit / dprime : '';                // c' = c / d'
    const lnBeta = ok ? crit * dprime : '';                                   // ln(beta) = c * d'
    const beta = ok ? Math.exp(lnBeta) : '';                                  // likelihood-ratio bias (<1 liberal, >1 conservative)
    const aPrime = ok ? (H >= F ? 0.5 + ((H - F) * (1 + H - F)) / (4 * H * (1 - F))
                                : 0.5 - ((F - H) * (1 + F - H)) / (4 * F * (1 - H))) : '';   // Grier (1971)
    const bGrier = ok ? (H >= F ? (H * (1 - H) - F * (1 - F)) / (H * (1 - H) + F * (1 - F))
                                : (F * (1 - F) - H * (1 - H)) / (F * (1 - F) + H * (1 - H))) : '';  // B''D-style bias (Grier 1971)
    const acc = t.length ? t.filter((x) => x.correct).length / t.length : 0;
    const bc = jsPsych.data.get().filter({ trial_type: 'browser-check' }).values()[0] || {};
    const inter = jsPsych.data.getInteractionData();
    const r4 = (x) => (x === '' ? '' : Math.round(x * 10000) / 10000);
    const est = jsPsych.data.get().filter({ phase: 'self_estimate' }).values()[0] || {};
    return {
      est_n_seen_correct: est.est_n_seen_correct, est_n_new_correct: est.est_n_new_correct,
      est_hit_rate: est.est_hit_rate, est_correct_rejection_rate: est.est_correct_rejection_rate,
      hit_rate: r4(hr), miss_rate: r4(nOld ? 1 - hr : 0), false_alarm_rate: r4(far),
      correct_rejection_rate: r4(nNew ? 1 - far : 0), overall_accuracy: r4(acc),
      n_hits: hits, n_misses: nOld - hits, n_false_alarms: fas, n_correct_rejections: nNew - fas,
      d_prime: r4(dprime), criterion_c: r4(crit), criterion_c_prime: r4(critPrime), beta: r4(beta), ln_beta: r4(lnBeta),
      a_prime: r4(aPrime), b_double_prime: r4(bGrier),
      n_old: nOld, n_new: nNew, excluded: acc <= 0.5, n_test_trials: t.length,
      n_window_blur: inter.filter({ event: 'blur' }).count(), n_fullscreen_exit: inter.filter({ event: 'fullscreenexit' }).count(),
      screen_width: bc.width, screen_height: bc.height, browser: bc.browser, browser_version: bc.browser_version,
      os: bc.os, vsync_rate: bc.vsync_rate, session_end_time: new Date().toISOString(),
      session_duration_min: Math.round(((new Date() - startTime) / 60000) * 100) / 100,
    };
  }
  function downloadCSV() {
    const blob = new Blob([jsPsych.data.get().csv()], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${jsPsych.data.get().values()[0]?.sona_id || 'unknown'}_${condition}_${stamp}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
  }

  // ---------- timeline ----------
  const timeline = [];

  // Informed consent (IRB text). Only the description of the faces differs between conditions.
  const faceWord = condition === 'HO' ? 'smiling' : 'neutral';
  const consentHTML = `<div class="left consent">
    <h2>Informed Consent: Seeing ${faceWord.charAt(0).toUpperCase() + faceWord.slice(1)} Faces</h2>
    <p>We are asking you to participate in a research study titled &ldquo;Facial Dynamics&rdquo;. We will describe this study to you and answer any of your questions. This study is being led by Dr. Inbal Ravreby, of the Psychology Department at Cornell university.</p>
    <h3>What the study is about</h3>
    <p>The purpose of this research is to learn about facial dynamics, and especially how they shape our perceptions and judgements. In this online study you will see photographs of ${faceWord} faces and make simple choices about them.</p>
    <h3>What we will ask you to do</h3>
    <p>This study is completed online on your own computer and takes about 30 minutes. You will first enter your SONA ID, age, gender, and race. You will then view a series of 40 photographs of ${faceWord} faces, one at a time. Next you will see 80 ${faceWord} faces and, for each one, choose between two options by pressing a key on your keyboard. At the end, we will ask a few short questions about how well you think you did.</p>
    <p>To take part you must be 18 or older, have normal or corrected-to-normal vision, and not have prosopagnosia (difficulty recognizing familiar faces). Please use a computer with a physical keyboard in a quiet place where you will not be interrupted, and sit with your eyes level with the center of the screen.</p>
    <p>The program records your responses and response times. It also records whether you leave full-screen mode or switch to another window or tab, and basic technical details about your browser and screen.</p>
    <h3>Risks and discomforts</h3>
    <p>We do not anticipate any risks from participating in this research. You may experience mild fatigue or eyestrain that is consistent with performing computer-based tasks. We do not expect these discomforts to be any greater than what you would experience during a typical day.</p>
    <h3>Benefits</h3>
    <p>By participating you will be a part of the scientific effort to better understand the role of facial dynamics in our social lives. You also might get some insights about the way you think and perceive smiles. However, there are no direct benefits to participants.</p>
    <h3>Incentives for participation</h3>
    <p>Students will receive 1 SONA credit, specific to the psychology department upon completion of this survey. If you choose not to participate in this research study, please ask your instructor, who should provide you with comparable assignments that you may choose to complete (e.g. writing assignments, participation in other research experiments etc.).</p>
    <h3>Privacy/Confidentiality/Data Security</h3>
    <p>Data will be kept confidential. You will be identified by a unique ID given to you, without any personal identifiable information. The data will be accessible only to lab members and relevant collaborators, and decoupled from personal information. All data analysis will occur in a controlled environment to ensure privacy of participants and data. We anticipate that your participation in this study presents no greater risk than everyday use of the Internet. Data collected from this experiment will be stored securely and then in Cornell Box administered by the principal investigator and accessible only to IRB-approved study members. De-identified data from this study may be shared with other researchers to advance science. We will remove or code any personal information that could identify you before files are shared with other researchers to ensure that, by current scientific standards and known methods, no one will be able to identify you from the information we share.</p>
    <h3>Sharing De-identified Data Collected in this Research</h3>
    <p>De-identified data from this study may be shared with the research community at large to advance science and health. We will remove or code any personal information that could identify you before files are shared with other researchers to ensure that, by current scientific standards and known methods, no one will be able to identify you from the information we share. Despite these measures, we cannot guarantee anonymity of your personal data.</p>
    <h3>Taking part is voluntary</h3>
    <p>Participation in this study is voluntary, and you may choose to refuse to continue participating before the study begins, or discontinue at any time, or skip any questions/procedures that may make you feel uncomfortable, with no penalty and no effect on the compensation earned before withdrawing or academic standing, record, or relationship with the university or other organization or service that may be involved with the research.</p>
    <h3>Follow up studies</h3>
    <p>We may contact you again to request your participation in a follow up study. As always, your participation will be voluntary, and we will ask for your explicit consent to participate in any of the follow up studies.</p>
    <h3>If you have questions</h3>
    <p>The main researcher conducting this study is Dr. Inbal Ravreby a Postdoctoral Researcher at Cornell University. Please ask any questions you have now. If you have questions later, you may contact Dr. Inbal Ravreby at inbal.ravreby@cornell.edu or at 607-339-8435. If you have any questions or concerns regarding your rights as a participant in this study, you may contact the Institutional Review Board (IRB) for Human Participants at 607-255-6182 or access their website at https://researchservices.cornell.edu/offices/IRB. You may also report your concerns or complaints anonymously through Ethicspoint online at www.hotline.cornell.edu or by calling toll free at 1-866-293-3077. Ethicspoint is an independent organization that serves as a liaison between the University and the person bringing the complaint so that anonymity can be ensured.</p>
    <h3>Statement of Consent</h3>
    <p>I have read the above information and have received answers to any questions I asked. I consent to take part in the study.</p>
    <p><small>This consent form will be kept by the researcher for five years beyond the end of the study.</small></p>
  </div>`;
  timeline.push({
    type: jsPsychHtmlButtonResponse,
    stimulus: consentHTML,
    choices: ['I agree to participate', 'I do not agree'],
    data: { phase: 'consent' },
    on_finish: (d) => { if (d.response === 1) jsPsych.abortExperiment('<p>Thank you. You chose not to participate. You may close this window.</p>'); },
  });
  timeline.push({ type: jsPsychFullscreen, fullscreen_mode: true,
    message: '<p>The experiment runs in full-screen mode.<br>Please do not leave full-screen until it is over.</p>',
    button_label: 'Continue' });
  timeline.push({
    type: jsPsychBrowserCheck,
    skip_features: ['webcam', 'microphone', 'webaudio'],
    inclusion_function: (d) => d.width >= CONFIG.MIN_WIDTH && d.height >= CONFIG.MIN_HEIGHT && !d.mobile,
    exclusion_message: () => '<p>Sorry, this experiment needs a laptop or desktop computer with a larger screen. ' +
      'Please reopen the link on a computer. You may close this window.</p>',
  });
  timeline.push({
    type: jsPsychSurveyHtmlForm,
    preamble: '<h3>Please enter the following information</h3>',
    html: `<div class="left">
      <label>SONA ID <input name="sona_id" type="text" required value="${sonaFromUrl.replace(/"/g, '')}"></label>
      <label>Age <input name="age" type="number" min="1" max="120" required></label>
      <label>Gender <select name="gender" required><option value="">Select...</option>
        <option>Man</option><option>Woman</option><option>Other</option></select></label>
      <label>Race <select name="race" required><option value="">Select...</option>
        <option>American Indian or Alaska Native</option><option>Asian</option>
        <option>Black or African American</option><option>Middle Eastern or North African</option>
        <option>Native Hawaiian or Pacific Islander</option><option>White</option>
        <option>Two or more races</option><option>Other</option><option>Prefer not to say</option></select></label></div>`,
    button_label: 'Continue',
    data: { phase: 'demographics' },
    on_finish: (d) => jsPsych.data.addProperties({ sona_id: d.response.sona_id, age: d.response.age, gender: d.response.gender, race: d.response.race }),
  });
  timeline.push({
    type: jsPsychPreload,
    images: [...[...previewSet, ...manifest.learning, ...manifest.test].map(img), 'keys2.svg'],
    message: '<p>Loading... please wait.</p>', show_progress_bar: true, max_load_time: 120000,
    error_message: '<p>The images could not be loaded. Please check your connection and reload the page.</p>',
  });

  timeline.push(page(
    '<p>In this experiment you will see a series of faces, one at a time.</p>' +
    '<p><b>Throughout the entire experiment, please keep looking at the center of the screen, where the + appears, ' +
    'even when the + is not on screen.</b></p>' +
    '<p>Please sit and watch each face as it appears.</p>' +
    '<p>First you will see a few faces so you know what to expect.</p>' +
    '<p>Press the SPACE BAR to begin.</p>',
    { on_finish: () => document.body.classList.add('trial-cursor-hidden') }));
  timeline.push(...learningBlock(previewSet, 'preview'));
  timeline.push(page(
    "<p>That is what the following part of the experiment looks like:</p>" +
    `<p>You will now see ${nLearn} faces, one at a time, each for ${faceSec} seconds. This part takes about ${learnMin} minutes.</p>` +
    '<p>Throughout the entire experiment, please keep looking at the center of the screen, where the + appears, ' +
    'even when the + is not on screen.</p>' +
    '<p>Press the SPACE BAR when you are ready to begin.</p>'));
  timeline.push(...learningBlock(learningSet, 'learning'));

  timeline.push(page(
    '<p>Now you will see a series of 80 faces, one at a time.</p>' +
    '<p>For each face, decide whether you saw it during the first part of the experiment.</p>' +
    '<p>If you think you SAW this face before, press <b>L</b> with your right index finger.<br>' +
    'If you think this face is NEW, press <b>S</b> with your left index finger.</p>' +
    '<p>Please respond as quickly and as accurately as possible.</p>' +
    '<p>Press the SPACE BAR when you are ready to begin.</p>'));
  timeline.push({   // response-key reminder: stays up until any key is pressed
    type: jsPsychHtmlKeyboardResponse, choices: 'ALL_KEYS',
    stimulus: '<img src="keys2.svg" alt="Keyboard: press L for old, S for new" style="max-height:82vh;max-width:92vw;display:block;margin:0 auto;">' +
              '<p style="margin-top:0.6em;font-size:0.9em;opacity:0.8">Press any key to begin.</p>',
    data: { phase: 'key_reminder' },
  });
  timeline.push(...testBlock);

  // self-estimates, asked in everyday wording (no signal-detection terms)
  timeline.push({
    type: jsPsychSurveyHtmlForm,
    preamble: '<h3>Almost done!</h3><p>Think back to the faces you were just asked about. Your best guess is fine.</p>',
    html: `<div class="left">
      <p>Out of the ${nOld} faces that you really had seen before, about how many do you think you correctly said you had seen?</p>
      <label><input name="est_old" type="number" min="0" max="${nOld}" step="1" required> out of ${nOld}</label>
      <p>Out of the ${nNew} brand-new faces, about how many do you think you correctly said were new?</p>
      <label><input name="est_new" type="number" min="0" max="${nNew}" step="1" required> out of ${nNew}</label></div>`,
    button_label: 'Continue',
    data: { phase: 'self_estimate' },
    on_start: () => document.body.classList.remove('trial-cursor-hidden'),
    on_finish: (d) => {
      const eo = Number(d.response.est_old), en = Number(d.response.est_new);
      d.est_n_seen_correct = eo; d.est_n_new_correct = en;
      d.est_hit_rate = Math.round((eo / nOld) * 10000) / 10000;
      d.est_correct_rejection_rate = Math.round((en / nNew) * 10000) / 10000;
    },
  });

  timeline.push({
    type: jsPsychHtmlKeyboardResponse, stimulus: '<p>Saving your data... please do not close this window.</p>',
    choices: 'NO_KEYS', trial_duration: 300, data: { phase: 'summary' },
    on_finish: (d) => Object.assign(d, computeSummary()),
  });
  if (!usePipe) {   // no DataPipe ID configured: download the data file instead
    timeline.push({ type: jsPsychHtmlKeyboardResponse, stimulus: '<p>(No server configured - downloading data file.)</p>',
      choices: 'NO_KEYS', trial_duration: 500, on_finish: downloadCSV });
  }
  timeline.push({
    type: jsPsychHtmlKeyboardResponse,
    stimulus: '<p>Thank you for participating!</p><p>This part of the experiment is now complete.</p>',
    choices: 'NO_KEYS', trial_duration: DEV ? 500 : 3000,
  });
  timeline.push({ type: jsPsychFullscreen, fullscreen_mode: false });

  jsPsych.run(timeline);
})();
