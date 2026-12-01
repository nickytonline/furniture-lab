// Compose the buildless controller; modules share this explicit application state.
(() => {
  const $ = (id) => document.getElementById(id);
  const app = {
    $,
    sequential:
      new URLSearchParams(window.location.search).get('sequence') !==
      'together',
    undoState: null,
    frame: null,
    jointFrame: null,
    preview: 0,
    tourStart: null,
    navigationVersion: 0,
    stepTransition: null,
    automated: false,
    playbackSpeed: 1,
  };
  app.key = app.sequential
    ? 'flatpack-lab:table:v5:individual'
    : 'flatpack-lab:table:v5';
  const {
    createStateStore,
    createNavigation,
    createView,
    createPlayback,
    createInteractions,
  } = window.Flatpack;
  Object.assign(
    app,
    createStateStore(app),
    createNavigation(app),
    createView(app),
    createPlayback(app),
    createInteractions(app),
  );
  app.state = app.fresh();
  app.resumeState = app.loadSavedState();
  app.parts = [
    $('part-top'),
    ...[1, 2, 3, 4].map((i) => $(`part-stud-${i}`)),
    ...[1, 2, 3, 4].map((i) => $(`part-leg-${i}`)),
    ...[1, 2, 3, 4].map((i) => $(`part-cam-${i}`)),
    $('part-screwdriver'),
  ];
  app.partsForm = $('parts-form');
  app.scene = new TableScene($('assembly'), {
    sequential: app.perLeg(),
    labels: [
      $('label-top'),
      ...[1, 2, 3, 4].map((i) => $(`label-stud-${i}`)),
      ...[1, 2, 3, 4].map((i) => $(`label-leg-${i}`)),
      ...[1, 2, 3, 4].map((i) => $(`label-cam-${i}`)),
      $('label-screwdriver'),
    ],
    camButtons: [1, 2, 3, 4].map((i) => $(`tighten-cam-${i}`)),
  });
  app.bindNavigation();
  app.bindPlayback();
  app.bindViewControls();
  app.bindSavedStateControls();
  $(app.sequential ? 'sequence-individual' : 'sequence-together').setAttribute(
    'aria-current',
    'page',
  );
  app.render();
  app.setRotation(0);
  app.setPreview(
    app.state.manual
      ? window.Flatpack.timing.phase.groupedLegsFitted
      : app.stepInfo(app.state.step).view,
  );
  app.writeStepHistory();
})();
