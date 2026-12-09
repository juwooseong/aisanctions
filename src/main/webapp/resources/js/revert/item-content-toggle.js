/* ============================================================================
 * item-content-toggle.js
 * ----------------------------------------------------------------------------
 * 항목심사 그리드(#sanctionRstTable) "항목내용 없는 행 접기/펼치기" — 분리 애드온.
 * revert/detail/detail.jsp 에서만 로드한다 (common_detail.js / manual-add-column.js 무수정).
 *
 * 동작:
 *   - 그리드가 그려질 때마다(draw.dt) "항목내용"(원본 데이터 배열 [3])이 비어 있거나 공백뿐인
 *     행에 .row-empty-ctt 클래스를 붙인다.
 *   - 접기 버튼(#btnToggleEmptyCtt)은 그리드 영역(.tbCon-detail)에 .hide-empty-ctt 클래스만
 *     켜고 끈다. CSS 로 .row-empty-ctt 행을 display:none 처리한다.
 *   - 기본은 펼침(전체 표시). 접힘 상태는 화면이 열려 있는 동안 BL 탭 이동, 임시저장 후 재조회,
 *     "수기 추가" 컬럼 추가/삭제(그리드 재생성) 후에도 그대로 유지된다. 새로고침하면 펼침으로 돌아온다.
 *
 * 행을 DataTables 검색 필터로 빼지 않고 CSS 로 숨기는 이유:
 *   common_detail.js 의 키 이동/클릭 하이라이트가 화면상의 행 순번(tr.eq(), #index_N,
 *   globalSanctionRstListData[순번])으로 행을 찾는다. 행을 DOM 에 그대로 두면 이 순번 연결,
 *   No 번호, 저장 파라미터가 모두 그대로 유지된다.
 *
 * 키 이동 보정 (접힘 상태일 때만):
 *   원래 키 이동은 숨겨진 행의 입력칸으로 focus 를 옮기려다 실패해 이동이 멈춘다.
 *   그래서 접힘 상태에서는 "수기입력"(.itm-inpt-hndg-inp)과 "수기 추가"(.manual-col-input)
 *   입력칸의 엔터/↓/↑/Tab 을 이 파일이 먼저 받아 보이는 행 사이에서만 이동시키고, 이벤트가
 *   document 까지 올라가지 않게 막는다 (#t2 에 위임 바인딩 → document 핸들러보다 먼저 실행).
 *   펼침 상태에서는 아무것도 하지 않아 기존 동작과 완전히 같다.
 * ============================================================================ */
(function () {
	"use strict";

	var TABLE_ID = 'sanctionRstTable';
	var EMPTY_ROW_CLASS = 'row-empty-ctt';   // 항목내용 없는 행
	var COLLAPSED_CLASS = 'hide-empty-ctt';  // 그리드 영역: 접힘 상태
	var CTT_DATA_IDX = 3;                    // 원본 데이터 배열에서 "항목내용" 위치 (fn_setSanctionRst)

	var collapsed = false;   // 기본 펼침
	var emptyCount = 0;      // 현재 그리드(선택된 BL 그룹)의 항목내용 없는 행 수

	// 숨김 CSS 는 이 화면에서만 필요하므로 공용 CSS 파일 대신 여기서 넣는다.
	$('<style type="text/css">'
		+ '.' + COLLAPSED_CLASS + ' #' + TABLE_ID + ' tbody tr.' + EMPTY_ROW_CLASS + ' { display: none; }'
		+ '.tbWrap .tbTop .item-ctt-toggle-btn { float: right; margin: 4px 5px 4px 0; }'
		+ '</style>').appendTo('head');

	function $area() {
		return $('#t2 .tbCon-detail');
	}

	function isEmptyCtt(v) {
		return $.trim(v === undefined || v === null ? '' : String(v)) === '';
	}

	function updateButton() {
		var $btn = $('#btnToggleEmptyCtt');
		if (collapsed) {
			$btn.text('▼ 전체 펼치기' + (emptyCount > 0 ? ' (' + emptyCount + '건 숨김)' : ''));
		} else {
			$btn.text('▲ 내용 없는 항목 접기');
		}
	}

	// 그리드가 새로 그려질 때마다 항목내용 없는 행 표시를 다시 붙인다.
	// (BL 탭 이동·재조회 시 fn_setSanctionRst 의 clear/rows.add → draw,
	//  "수기 추가" 컬럼 추가/삭제 시 manual-add-column.js 의 destroy 후 재생성 → draw)
	function markEmptyRows(api) {
		var cnt = 0;
		api.rows().every(function () {
			var d = this.data();
			var empty = isEmptyCtt(d ? d[CTT_DATA_IDX] : '');
			$(this.node()).toggleClass(EMPTY_ROW_CLASS, empty);
			if (empty) { cnt++; }
		});
		emptyCount = cnt;
		updateButton();
	}

	// DataTables 1.10 이벤트는 document 까지 버블링되므로 테이블이 재생성되어도 이 바인딩은 유지된다.
	$(document).on('draw.dt', function (e, settings) {
		if (!settings || !settings.nTable || settings.nTable.id !== TABLE_ID) { return; }
		markEmptyRows(new $.fn.dataTable.Api(settings));
	});

	function setCollapsed(on) {
		collapsed = on;
		$area().toggleClass(COLLAPSED_CLASS, on);
		// 숨겨질 행의 입력칸에 포커스가 있으면 풀어준다 (onchange 로 입력값은 그대로 반영됨)
		if (on) {
			var $focus = $(document.activeElement);
			if ($focus.closest('tr.' + EMPTY_ROW_CLASS).length > 0) {
				$focus.blur();
			}
			$('#' + TABLE_ID).find('tr.' + EMPTY_ROW_CLASS).find('td').removeClass('selected-sanction');
		}
		updateButton();
	}

	$(document).on('click', '#btnToggleEmptyCtt', function (e) {
		e.preventDefault();
		setCollapsed(!collapsed);
	});

	// 원본과 같은 하이라이트: "항목" 칸(td:eq(2)) + "수기입력" 칸(td:eq(4)) 또는 "수기 추가" 자신의 칸
	function highlightRow($input, isManual) {
		var $tr = $input.closest('tr');
		$('#' + TABLE_ID).find('tr').find('td').removeClass('selected-sanction');
		$tr.find('td').eq(2).addClass('selected-sanction');
		if (isManual) {
			$input.closest('td').addClass('selected-sanction');
		} else {
			$tr.find('td').eq(4).addClass('selected-sanction');
		}
	}

	$(function () {
		updateButton();

		$('#t2').on('keydown', '.itm-inpt-hndg-inp, .manual-col-input', function (e) {
			if (!collapsed || window.globalCallType !== 'A') { return; }

			var k = e.keyCode;
			if (k !== 13 && k !== 40 && k !== 38 && k !== 9) { return; }

			var $this = $(this);
			var isManual = $this.hasClass('manual-col-input');
			// 같은 컬럼의 입력칸 중 보이는 행만 (수기 추가는 비활성 칸도 제외 — manual-add-column.js 와 동일)
			var $list = isManual
				? $('#' + TABLE_ID + ' .manual-col-input[data-colid="' + $this.data('colid') + '"]:not(:disabled)')
				: $('#' + TABLE_ID + ' .itm-inpt-hndg-inp');
			$list = $list.filter(function () {
				return !$(this).closest('tr').hasClass(EMPTY_ROW_CLASS);
			});

			var idx = $list.index(this);
			if (idx < 0) { return; }

			// 원본 핸들러(common_detail.js / manual-add-column.js)는 숨겨진 칸으로 이동하려다 멈추므로 실행하지 않는다.
			e.stopPropagation();
			if (k === 9) { e.preventDefault(); }   // Tab 은 원본처럼 브라우저 기본 이동을 막는다

			var step = (k === 38 || (k === 9 && e.shiftKey)) ? -1 : 1;
			var next = idx + step;
			if (next < 0 || next >= $list.length) { return; }

			var $target = $list.eq(next);
			highlightRow($target, isManual);
			$target.focus().select();
		});
	});
})();
