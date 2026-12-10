/* ============================================================================
 * anno-toolbar-toggle.js
 * ----------------------------------------------------------------------------
 * 심사상세 이미지 영역 형광펜·핀 툴바(#annoToolbar) 보이기/숨기기 — 분리 애드온.
 * revert/detail/detail.jsp 에서만 로드한다 (annotation-host.js / genesis.js 무수정).
 *
 * 목적:
 *   툴바가 이미지 위(왼쪽 위)에 겹쳐 떠 있어, 이미지를 확대하거나 이미지가 크면 내용을 가리던 불편 해소.
 *
 * 동작:
 *   - 이미지 아래 도구 줄(확대/축소·회전 버튼 옆)의 #annoToolbarToggle 버튼 또는 Alt+H 로 숨기고 보인다.
 *     (입력칸·텍스트영역에 포커스가 있으면 Alt+H 는 동작하지 않음)
 *   - 숨기면 툴바에 .anno-collapsed 클래스만 붙이고, CSS(annotation.css)로 툴바 전체
 *     (이동/형광펜/핀/원문보기 버튼, 색상 팔레트)를 숨긴다 → 이미지 위에 남는 것이 없음.
 *     원문보기 버튼(#viewModeBtn)의 SWIFT 문서 숨김(genesis.js 의 인라인 display)은 그대로 두고,
 *     다시 보이면 원래 상태로 보인다.
 *   - 버튼 아이콘 : 보이는 중 fa-eye-slash(숨기기), 숨긴 중 fa-eye(보이기)
 *   - 접을 때 형광펜·핀 모드였으면 이동 모드로 되돌린다 (툴바가 안 보이는데 클릭으로 형광펜/핀이
 *     찍히는 실수 방지). 이동 버튼 클릭을 그대로 발생시켜 annotation-host.js 의 모드 전환을 사용.
 *   - 기본은 펼침. 접힘 상태는 브라우저(localStorage)에 저장해 다음에 상세 화면을 열어도 유지된다.
 * ============================================================================ */
(function () {
	"use strict";

	var TOOLBAR_ID = 'annoToolbar';
	var TOGGLE_ID = 'annoToolbarToggle';
	var COLLAPSED_CLASS = 'anno-collapsed';
	var STORAGE_KEY = 'aisanction.revertDetail.annoToolbarCollapsed';

	function loadState() {
		try { return window.localStorage.getItem(STORAGE_KEY) === 'Y'; } catch (e) { return false; }
	}

	function saveState(collapsed) {
		try { window.localStorage.setItem(STORAGE_KEY, collapsed ? 'Y' : 'N'); } catch (e) { /* 저장 불가 시 화면 안에서만 유지 */ }
	}

	function updateToggle(collapsed) {
		var $btn = $('#' + TOGGLE_ID);
		$btn.attr('title', collapsed ? '형광펜·핀 도구 보이기 (Alt+H)' : '형광펜·핀 도구 숨기기 (Alt+H)')
			.attr('aria-pressed', collapsed ? 'true' : 'false');
		$btn.find('i').attr('class', collapsed ? 'fa fa-eye fa-lg' : 'fa fa-eye-slash fa-lg');
	}

	function setCollapsed(collapsed, save) {
		var $bar = $('#' + TOOLBAR_ID);
		if (!$bar.length) { return; }

		if (collapsed) {
			// 형광펜·핀 모드면 이동 모드로 (annotation-host.js 의 모드 버튼 클릭 핸들러 사용)
			var $nav = $bar.find('.anno-mode-btn[data-anno-mode="navigate"]');
			if ($nav.length && !$nav.hasClass('active')) {
				$nav.trigger('click');
			}
		}
		$bar.toggleClass(COLLAPSED_CLASS, collapsed);
		updateToggle(collapsed);
		if (save) { saveState(collapsed); }
	}

	function isCollapsed() {
		return $('#' + TOOLBAR_ID).hasClass(COLLAPSED_CLASS);
	}

	$(document).on('click', '#' + TOGGLE_ID, function (e) {
		e.preventDefault();
		setCollapsed(!isCollapsed(), true);
		this.blur();
	});

	// Alt+H : 접기/펼치기 (입력 중에는 무시)
	$(document).on('keydown', function (e) {
		if (!e.altKey || e.ctrlKey || e.shiftKey || e.metaKey) { return; }
		if (e.keyCode !== 72) { return; }   // H
		if ($(e.target).is('input, textarea, select, [contenteditable="true"]')) { return; }
		if (!$('#' + TOOLBAR_ID).length) { return; }
		e.preventDefault();
		setCollapsed(!isCollapsed(), true);
	});

	$(function () {
		// annotation-host.js 초기화(이동 모드 설정) 이후에 저장된 상태 적용
		setCollapsed(loadState(), false);
	});
})();
