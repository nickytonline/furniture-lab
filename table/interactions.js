// Pointer/keyboard camera manipulation and drawing option controls.
(() => {
  window.Flatpack.createInteractions = (app) => {
    const $ = app.$;

    function bindViewControls() {
      const canvas = $('assembly');
      let drag = null;
      canvas.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        // Text inside a label remains selectable; dragging the drawing rotates it.
        if (event.target !== canvas && !event.target.matches?.('input, button'))
          return;
        drag = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          angle: Number($('rotation-range').value),
          moved: false,
        };
      });
      canvas.addEventListener('pointermove', (event) => {
        if (!drag || event.pointerId !== drag.id) return;
        if (
          !drag.moved &&
          Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6
        )
          return;
        if (!drag.moved) {
          app.stop();
          document.getSelection?.()?.removeAllRanges();
        }
        drag.moved = true;
        canvas.dataset.manipulating = 'true';
        event.preventDefault?.();
        canvas.setPointerCapture(event.pointerId);
        app.setRotation(drag.angle + (event.clientX - drag.x) * 0.45);
        canvas.style.cursor = 'grabbing';
      });
      function endDrag(event) {
        if (!drag || event.pointerId !== drag.id) return;
        if (canvas.hasPointerCapture(event.pointerId))
          canvas.releasePointerCapture(event.pointerId);
        drag = null;
        canvas.dataset.manipulating = 'false';
        canvas.style.cursor = 'grab';
      }
      canvas.addEventListener('pointerup', endDrag);
      canvas.addEventListener('pointercancel', endDrag);
      canvas.addEventListener('lostpointercapture', endDrag);
      canvas.addEventListener('selectstart', (event) => {
        if (drag?.moved) event.preventDefault();
      });
      canvas.addEventListener('keydown', (event) => {
        if (event.target !== canvas) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          app.setRotation(
            Number($('rotation-range').value) +
              (event.key === 'ArrowLeft' ? -1 : 1) * (event.shiftKey ? 15 : 5),
          );
        } else if (event.key === 'Home') {
          event.preventDefault();
          app.setRotation(0);
        }
      });
      $('rotation-range').addEventListener('input', (e) => {
        app.stop();
        app.setRotation(Number(e.target.value));
      });
      $('rotate-left').addEventListener('click', () =>
        app.setRotation(Number($('rotation-range').value) - 45),
      );
      $('rotate-right').addEventListener('click', () =>
        app.setRotation(Number($('rotation-range').value) + 45),
      );
      $('zoom-view').addEventListener('click', () => {
        app.scene.zoom = app.scene.zoom === 1.5 ? 1 : 1.5;
        $('zoom-view').textContent = app.scene.zoom === 1.5 ? '1.5×' : '1×';
        $('zoom-view').setAttribute(
          'aria-label',
          app.scene.zoom === 1.5
            ? 'Fit all pieces in view'
            : 'Enlarge pieces to 1.5 times',
        );
        app.scene.requestDraw();
      });

      $('show-labels').addEventListener('change', (event) => {
        app.scene.showLabels = event.target.checked;
        app.scene.requestDraw();
      });
      $('magnify-view').addEventListener('change', (event) =>
        app.scene.setMagnifier(event.target.checked),
      );
    }
    return { bindViewControls };
  };
})();
