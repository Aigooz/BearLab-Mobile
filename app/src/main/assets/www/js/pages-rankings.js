/* BearLab rankings and observed model performance. */
(function (global) {
  'use strict';
  var U = global.U;
  var C = global.PagesCore;
  var h = C.h;

  var PERIODS = [
    { key: 'today', label: '今天', meta: '过去 24 小时' },
    { key: 'week', label: '本周', meta: '过去 7 天' },
    { key: 'month', label: '本月', meta: '过去 30 天' },
    { key: 'year', label: '今年', meta: '过去 12 个月' }
  ];
  var REFRESH_OPTIONS = [
    { value: 30000, label: '30 秒' },
    { value: 60000, label: '1 分钟' },
    { value: 300000, label: '5 分钟' },
    { value: 0, label: '关闭' }
  ];
  var COLORS = ['#0873ca', '#0b8f7a', '#d98819', '#c84b76', '#7357d6', '#2bb6c9', '#8fbf3f'];

  function number(value) {
    var n = Number(value);
    return isFinite(n) && n >= 0 ? n : 0;
  }

  function metricNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    var n = Number(value);
    return isFinite(n) && n >= 0 ? n : null;
  }

  function signedNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    var n = Number(value);
    return isFinite(n) ? n : null;
  }

  function duration(value) {
    var n = metricNumber(value);
    if (n === null) return '—';
    if (n >= 60000) return (n / 60000).toFixed(n >= 600000 ? 0 : 1) + ' min';
    if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 1 : 2) + ' s';
    return Math.round(n) + ' ms';
  }

  function percent(value, digits) {
    var n = metricNumber(value);
    if (n === null) return '—';
    return n.toFixed(digits === undefined ? 1 : digits) + '%';
  }

  function share(value, digits) {
    var n = metricNumber(value);
    if (n === null) return '—';
    return n.toFixed(digits === undefined ? 1 : digits) + '%';
  }

  function signed(value, suffix) {
    var n = signedNumber(value);
    if (n === null) return '—';
    return (n > 0 ? '+' : '') + n.toFixed(1) + (suffix || '');
  }

  function tps(value) {
    var n = metricNumber(value);
    return n === null ? '—' : n.toFixed(1) + ' tok/s';
  }

  function timestamp(value) {
    if (!value) return '—';
    return U.datetime(value);
  }

  function periodLabel(period) {
    return PERIODS.filter(function (item) { return item.key === period; })[0] || PERIODS[0];
  }

  function svg(tag, attrs) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs || {}).forEach(function (key) { node.setAttribute(key, attrs[key]); });
    return node;
  }

  function chart(values, labels, options) {
    var count = values.length;
    if (!count) return C.emptyState('暂无趋势数据', '切换周期后再试', 'chart');
    var width = Math.max(300, count <= 12 ? 320 : count * 18);
    var compact = options.compact === true;
    var height = compact ? 34 : 172;
    var left = compact ? 1 : 5;
    var right = compact ? 1 : 43;
    var top = compact ? 2 : 14;
    var bottom = compact ? 2 : 25;
    var plotWidth = width - left - right, plotHeight = height - top - bottom;
    var max = Math.max.apply(null, values) || 1;
    var magnitude = Math.pow(10, Math.floor(Math.log(max * 1.12) / Math.LN10));
    var scaled = max * 1.12 / magnitude;
    max = magnitude * (scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10);
    function x(index) { return left + (count === 1 ? plotWidth / 2 : index * plotWidth / (count - 1)); }
    function y(value) { return top + plotHeight - number(value) / max * plotHeight; }
    var node = svg('svg', {
      viewBox: '0 0 ' + width + ' ' + height, width: String(width), height: String(height),
      class: 'rankings-trend-svg' + (compact ? ' rankings-sparkline' : ''), role: 'img',
      'aria-label': options.title + '，' + count + ' 个时段'
    });
    if (!compact) {
      [0, .5, 1].forEach(function (part) {
        var value = max * part, yy = y(value);
        node.appendChild(svg('line', { x1: left, x2: left + plotWidth, y1: yy, y2: yy, class: 'rankings-grid-line' }));
        var text = svg('text', { x: width - 4, y: yy + 3, 'text-anchor': 'end', class: 'rankings-axis-text' });
        text.textContent = options.format(value);
        node.appendChild(text);
      });
    }
    var line = values.map(function (value, index) {
      return (index ? 'L' : 'M') + x(index).toFixed(1) + ' ' + y(value).toFixed(1);
    }).join(' ');
    var area = line + ' L' + x(count - 1).toFixed(1) + ' ' + (top + plotHeight) +
      ' L' + x(0).toFixed(1) + ' ' + (top + plotHeight) + ' Z';
    node.appendChild(svg('path', { d: area, class: 'rankings-trend-area' }));
    node.appendChild(svg('path', { d: line, class: 'rankings-trend-line' }));
    if (!compact) {
      var step = count <= 7 ? 1 : count <= 14 ? 2 : count <= 26 ? 4 : 8;
      for (var index = count - 1; index >= 0; index -= step) {
        var label = svg('text', {
          x: x(index), y: height - 6,
          'text-anchor': index === 0 ? 'start' : index === count - 1 ? 'end' : 'middle',
          class: 'rankings-axis-text'
        });
        label.textContent = labels[index] || '';
        node.appendChild(label);
      }
    }
    return node;
  }

  function groupedHistory(history, key, valueKey) {
    var points = history && Array.isArray(history.points) ? history.points : [];
    var order = history && Array.isArray(history[key]) ? history[key] : [];
    var labels = [];
    var byLabel = Object.create(null);
    points.forEach(function (point) {
      var label = point.label || (point.ts ? timestamp(point.ts) : '');
      if (!label) return;
      var name = String(point[key === 'models' ? 'model' : 'vendor'] || '');
      if (!name) return;
      var labelKey = label + '\u0000' + String(point.ts || '');
      if (labels.indexOf(labelKey) < 0) {
        labels.push(labelKey);
        byLabel[labelKey] = Object.create(null);
      }
      byLabel[labelKey][name] = (byLabel[labelKey][name] || 0) + Number(point[valueKey] || 0);
    });
    var names = order.map(function (item) {
      return String(item.name || '');
    }).filter(Boolean);
    points.forEach(function (point) {
      var name = String(point[key === 'models' ? 'model' : 'vendor'] || '');
      if (name && names.indexOf(name) < 0) names.push(name);
    });
    return {
      labels: labels.map(function (key) { return key.split('\u0000')[0]; }),
      keys: labels,
      byLabel: byLabel,
      names: names
    };
  }

  function stackedChart(history, key, valueKey, options) {
    options = options || {};
    var grouped = groupedHistory(history, key, valueKey);
    if (!grouped.labels.length || !grouped.names.length) {
      return C.emptyState(options.empty || '暂无历史数据', '', 'chart');
    }
    var width = Math.max(320, grouped.labels.length * (grouped.labels.length > 14 ? 20 : 28));
    var height = 218, left = 6, right = 46, top = 22, bottom = 31;
    var plotWidth = width - left - right, plotHeight = height - top - bottom;
    var totals = grouped.keys.map(function (labelKey) {
      return grouped.names.reduce(function (sum, name) {
        return sum + Number(grouped.byLabel[labelKey][name] || 0);
      }, 0);
    });
    var maxTotal = Math.max.apply(null, totals.concat([1]));
    var magnitude = Math.pow(10, Math.floor(Math.log(maxTotal * 1.1) / Math.LN10));
    var scaled = maxTotal * 1.1 / magnitude;
    maxTotal = magnitude * (scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10);
    var gap = Math.min(7, Math.max(2, plotWidth / grouped.labels.length * .18));
    var barWidth = Math.max(3, plotWidth / grouped.labels.length - gap);
    var node = svg('svg', {
      viewBox: '0 0 ' + width + ' ' + height, width: String(width), height: String(height),
      class: 'rankings-trend-svg rankings-stacked-svg', role: 'img',
      'aria-label': options.title + '，' + grouped.labels.length + ' 个时段'
    });
    [0, .5, 1].forEach(function (part) {
      var value = maxTotal * part, yy = top + plotHeight - value / maxTotal * plotHeight;
      node.appendChild(svg('line', {
        x1: left, x2: left + plotWidth, y1: yy, y2: yy, class: 'rankings-grid-line'
      }));
      var text = svg('text', {
        x: width - 4, y: yy + 3, 'text-anchor': 'end', class: 'rankings-axis-text'
      });
      text.textContent = options.format(value);
      node.appendChild(text);
    });
    grouped.keys.forEach(function (labelKey, index) {
      var center = left + (index + .5) * plotWidth / grouped.labels.length;
      var bottom = top + plotHeight;
      grouped.names.forEach(function (name, seriesIndex) {
        var raw = Number(grouped.byLabel[labelKey][name] || 0);
        var heightPx = raw / maxTotal * plotHeight;
        if (heightPx <= 0) return;
        bottom -= heightPx;
        var rect = svg('rect', {
          x: String(center - barWidth / 2), y: String(bottom),
          width: String(barWidth), height: String(heightPx),
          fill: COLORS[seriesIndex % COLORS.length],
          class: 'rankings-stack-bar'
        });
        rect.appendChild(svg('title', null));
        rect.lastChild.textContent = grouped.labels[index] + ' · ' + name + ' · ' + options.format(raw);
        node.appendChild(rect);
      });
    });
    var step = grouped.labels.length <= 7 ? 1 : grouped.labels.length <= 14 ? 2 : grouped.labels.length <= 26 ? 4 : 8;
    for (var index = grouped.labels.length - 1; index >= 0; index -= step) {
      var x = left + (index + .5) * plotWidth / grouped.labels.length;
      var label = svg('text', {
        x: String(x), y: height - 7,
        'text-anchor': index === 0 ? 'start' : index === grouped.labels.length - 1 ? 'end' : 'middle',
        class: 'rankings-axis-text'
      });
      label.textContent = grouped.labels[index];
      node.appendChild(label);
    }
    var legend = h('div', { class: 'rankings-legend' }, grouped.names.slice(0, options.legendLimit || 8).map(function (name, index) {
      return h('span', null,
        h('i', { style: { background: COLORS[index % COLORS.length] } }),
        name);
    }));
    return h('div', null,
      h('div', { class: 'rankings-trend-scroll' }, node),
      legend);
  }

  function metric(label, value, detail, icon) {
    return h('div', { class: 'rankings-metric' },
      h('span', { class: 'rankings-metric-label' }, h('i', { html: U.ic(icon || 'chart', 16) }), label),
      h('strong', null, value), h('small', null, detail || ''));
  }

  function panel(title, subtitle, body, badge) {
    return h('section', { class: 'rankings-panel' },
      h('div', { class: 'rankings-panel-head' },
        h('div', null, h('strong', null, title), subtitle ? h('small', null, subtitle) : null),
        badge ? h('span', { class: 'badge' }, badge) : null),
      body);
  }

  function modelColors(models) {
    var colors = Object.create(null);
    models.forEach(function (item, index) {
      colors[item.model_name] = COLORS[index % COLORS.length];
    });
    return colors;
  }

  function rankingRows(items, options) {
    options = options || {};
    var rows = Array.isArray(items) ? items.slice() : [];
    if (!rows.length) return C.emptyState(options.empty || '暂无数据', '这个周期还没有记录', 'chart');
    var max = rows.reduce(function (top, item) {
      return Math.max(top, number(options.kind === 'vendor' ? item.total_tokens : item.total_tokens));
    }, 0) || 1;
    var colors = options.colors || {};
    return h('div', { class: 'rankings-rank-list' }, rows.map(function (item, index) {
      var name = String(options.kind === 'vendor' ? item.vendor : item.model_name);
      var vendor = options.kind === 'vendor' ? item.top_model : item.vendor;
      var value = number(item.total_tokens);
      var bar = Math.max(.5, Math.min(100, value / max * 100));
      return h('div', { class: 'rankings-rank-row' },
        h('span', { class: 'rankings-rank-number' + (index < 3 ? ' top' : '') }, String(item.rank || index + 1)),
        h('span', { class: 'rankings-rank-mark', style: {
          background: colors[name] || COLORS[index % COLORS.length]
        }, 'aria-hidden': 'true' }, String(name).slice(0, 1).toUpperCase()),
        h('span', { class: 'rankings-rank-name' },
          h('strong', { title: name }, name),
          h('small', { title: vendor || '' }, vendor || '—')),
        h('span', { class: 'rankings-rank-value' },
          h('b', null, U.tokens(value)),
          h('small', null, share(item.share) + ' · ' + signed(item.growth_pct, '%'))),
        h('span', { class: 'rankings-rank-bar', 'aria-hidden': 'true' },
          h('i', { style: { width: bar.toFixed(2) + '%' } })));
    }));
  }

  function moverRows(items, direction) {
    var rows = Array.isArray(items) ? items : [];
    if (!rows.length) return C.emptyState(direction === 'up' ? '暂无上升榜' : '暂无下降榜', '', 'chart');
    return h('div', { class: 'rankings-movers' }, rows.map(function (item) {
      var delta = Number(item.rank_delta);
      var good = direction === 'up' ? delta > 0 : delta < 0;
      return h('div', { class: 'rankings-mover-row' },
        h('span', { class: 'rankings-mover-delta ' + (good ? 'up' : 'down') },
          direction === 'up' ? '↑' : '↓', String(Math.abs(delta) || 0)),
        h('div', { class: 'rankings-mover-name' },
          h('strong', { title: item.model_name }, item.model_name),
          h('small', null, item.vendor + ' · 当前第 ' + (item.current_rank || '—') + ' 名')),
        h('b', null, signed(item.growth_pct, '%')));
    }));
  }

  function vendorDonut(vendors) {
    var rows = Array.isArray(vendors) ? vendors.slice(0, 7) : [];
    if (!rows.length) return C.emptyState('暂无厂商占比', '', 'chart');
    var total = rows.reduce(function (sum, item) {
      return sum + number(item.share);
    }, 0);
    var ring = svg('svg', { viewBox: '0 0 120 120', class: 'rankings-donut', role: 'img',
      'aria-label': '厂商 Token 占比' });
    ring.appendChild(svg('circle', { cx: 60, cy: 60, r: 43, class: 'rankings-donut-track' }));
    var offset = 0;
    rows.forEach(function (item, index) {
      var span = Number(item.share);
      if (!isFinite(span) || span <= 0) return;
      ring.appendChild(svg('circle', {
        cx: 60, cy: 60, r: 43, pathLength: 100,
        'stroke-dasharray': Math.max(.4, span - .7) + ' ' + (100 - Math.max(.4, span - .7)),
        'stroke-dashoffset': String(-(offset + .35)),
        transform: 'rotate(-90 60 60)', class: 'rankings-donut-segment',
        stroke: COLORS[index % COLORS.length]
      }));
      offset += span;
    });
    return h('div', { class: 'rankings-share-body' },
      h('div', { class: 'rankings-donut-wrap' }, ring),
      h('div', { class: 'rankings-share-legend' }, rows.map(function (item, index) {
        return h('div', { class: 'rankings-share-row' },
          h('i', { style: { background: COLORS[index % COLORS.length] } }),
          h('span', { title: item.vendor }, item.vendor),
          h('b', null, share(item.share)));
      })));
  }

  function performanceOverview(data) {
    var summary = data.summary || {};
    var models = Array.isArray(data.models) ? data.models : [];
    return h('div', { class: 'rankings-perf-summary' },
      metric('平均延迟', duration(summary.latency_ms), '已观测模型', 'clock'),
      metric('成功率', percent(summary.success_rate), '窗口内汇总', 'check'),
      metric('Output TPS', tps(summary.tps), '完成请求的平均输出速率', 'bolt'),
      metric('覆盖模型', U.num(models.length), '过去 24 小时', 'grid'));
  }

  function successTrend(points, model) {
    var valid = (Array.isArray(points) ? points : []).filter(function (point) {
      return point && metricNumber(point.success_rate) !== null;
    });
    var values = valid.map(function (point) { return metricNumber(point.success_rate); });
    if (!values.length) return h('span', { class: 'rankings-spark-empty' }, '近况 —');
    var latest = values[values.length - 1];
    var labels = valid.map(function (point) {
      return point && point.ts ? timestamp(point.ts) : '';
    });
    return h('span', { class: 'rankings-row-spark' },
      values.length > 1 ? chart(values, labels, {
        title: model + ' 近况成功率',
        format: function (value) { return percent(value); },
        compact: true
      }) : null,
      h('b', null, '近况 ' + percent(latest)));
  }

  function perfTable(models, onSelect) {
    var rows = Array.isArray(models) ? models.slice() : [];
    if (!rows.length) return C.emptyState('暂无性能记录', '平台尚未返回模型指标', 'activity');
    rows.sort(function (a, b) {
      var successA = metricNumber(a.success_rate);
      var successB = metricNumber(b.success_rate);
      if (successA === null && successB !== null) return 1;
      if (successA !== null && successB === null) return -1;
      var tpsA = metricNumber(a.tps);
      var tpsB = metricNumber(b.tps);
      return (successB === null ? 0 : successB) - (successA === null ? 0 : successA) ||
        (tpsB === null ? 0 : tpsB) - (tpsA === null ? 0 : tpsA);
    });
    var list = h('div', { class: 'rankings-perf-list' });
    var count = h('small', { class: 'rankings-perf-count' });
    var search = h('input', {
      class: 'input rankings-perf-search', type: 'search',
      placeholder: '搜索模型', 'aria-label': '搜索模型性能',
      oninput: function () { renderRows(search.value); }
    });
    function renderRows(keyword) {
      var query = String(keyword || '').trim().toLowerCase();
      var filtered = rows.filter(function (item) {
        return !query || item.model_name.toLowerCase().indexOf(query) >= 0;
      });
      list.innerHTML = '';
      count.textContent = query ? filtered.length + ' / ' + rows.length : rows.length + ' 个模型';
      if (!filtered.length) {
        list.appendChild(C.emptyState('没有匹配的模型', '换个关键词再试', 'activity'));
        return;
      }
      filtered.forEach(function (item) {
        var recent = Array.isArray(item.recent_success_series) ? item.recent_success_series : [];
        list.appendChild(h('button', {
          class: 'rankings-perf-row', type: 'button',
          'aria-label': '查看 ' + item.model_name + ' 性能',
          onclick: function () { onSelect(item.model_name); }
        },
          h('span', { class: 'rankings-perf-name' }, h('strong', null, item.model_name),
            h('small', null, '延迟 ' + duration(item.latency_ms)),
            successTrend(recent, item.model_name)),
          h('span', { class: 'rankings-perf-cell' }, h('small', null, '成功率'), h('b', null, percent(item.success_rate))),
          h('span', { class: 'rankings-perf-cell' }, h('small', null, 'TPS'), h('b', null, tps(item.tps))),
          h('span', { class: 'rankings-perf-arrow', html: U.ic('chevron', 16) })));
      });
    }
    renderRows('');
    return h('div', { class: 'rankings-perf-section' },
      h('div', { class: 'rankings-perf-tools' }, search, count),
      list);
  }

  function perfNarrative(data) {
    var summary = data.summary || {};
    var series = Array.isArray(data.series) ? data.series : [];
    var latest = series.filter(function (item) {
      return item && (item.ttft_ms !== null || item.latency_ms !== null || item.tps !== null);
    }).slice(-1)[0] || null;
    var clauses = [
      '过去 24 小时成功率 ' + percent(summary.success_rate),
      '平均延迟 ' + duration(summary.latency_ms),
      '输出速度 ' + tps(summary.tps)
    ];
    var sentence = clauses.join('，') + '。';
    if (latest) {
      sentence += ' 最近一个观测窗口的 TTFT 为 ' + duration(latest.ttft_ms) +
        '，完整响应 ' + duration(latest.latency_ms) + '。';
    }
    return h('p', { class: 'rankings-perf-narrative' }, sentence);
  }

  function perfDetail(data, onGroup) {
    if (!data || !data.summary) return C.emptyState('暂无该模型性能数据', '平台没有返回可用的观测窗口', 'activity');
    var summary = data.summary;
    var series = Array.isArray(data.series) ? data.series : [];
    function metricSeries(key) {
      var values = [];
      var labels = [];
      series.forEach(function (item) {
        var value = metricNumber(item && item[key]);
        if (value === null) return;
        values.push(value);
        labels.push(item && item.ts ? timestamp(item.ts) : '');
      });
      return { values: values, labels: labels };
    }
    var latency = metricSeries('latency_ms');
    var ttft = metricSeries('ttft_ms');
    var throughput = metricSeries('tps');
    var successes = metricSeries('success_rate');
    var groups = Array.isArray(data.groups) ? data.groups : [];
    var latestTtft = ttft.values.length ? ttft.values[ttft.values.length - 1] : null;
    var latestLatency = latency.values.length ? latency.values[latency.values.length - 1] : null;
    return h('div', { class: 'rankings-perf-detail' },
      perfNarrative(data),
      h('div', { class: 'rankings-perf-summary' },
        metric('TTFT', latestTtft !== null ? duration(latestTtft) : '—',
          '最近观测序列', 'clock'),
        metric('平均延迟', duration(summary.latency_ms),
          latestLatency !== null ? '最近 ' + duration(latestLatency) : '模型汇总', 'activity'),
        metric('成功率', percent(summary.success_rate), '模型汇总', 'check'),
        metric('Output TPS', tps(summary.tps), '模型汇总 · 服务端观测', 'bolt')),
      series.length ? panel('延迟与吞吐趋势', 'TTFT、完整响应与 Output TPS',
        h('div', { class: 'rankings-perf-detail-charts' },
          h('div', { class: 'rankings-perf-chart' },
            h('strong', { class: 'rankings-inline-chart-title' }, '平均延迟'),
            chart(latency.values, latency.labels, { title: '模型平均延迟', format: duration })),
          h('div', { class: 'rankings-perf-chart' },
            h('strong', { class: 'rankings-inline-chart-title' }, 'TTFT'),
            chart(ttft.values, ttft.labels, { title: '模型 TTFT', format: duration })),
          h('div', { class: 'rankings-perf-chart' },
            h('strong', { class: 'rankings-inline-chart-title' }, 'Output TPS'),
            chart(throughput.values, throughput.labels, {
              title: '模型 Output TPS', format: function (value) {
                var tpsValue = metricNumber(value);
                return tpsValue === null ? '—' : tpsValue.toFixed(0);
              }
            })),
          h('div', { class: 'rankings-perf-chart' },
            h('strong', { class: 'rankings-inline-chart-title' }, '近况成功率'),
            chart(successes.values, successes.labels, {
              title: '模型成功率', format: function (value) { return percent(value, 0); }
            })))) : null,
      groups.length ? panel('分组性能', '按模型路由分组',
        h('div', { class: 'rankings-groups' }, groups.map(function (item) {
          return h('button', {
            class: 'rankings-group-row', type: 'button',
            'aria-label': '查看 ' + item.group + ' 分组详情',
            onclick: function () { onGroup(item.group); }
          },
            h('span', { class: 'rankings-group-name' }, h('strong', null, item.group),
              h('small', null, 'TTFT ' + duration(item.ttft_ms) + ' · 延迟 ' + duration(item.latency_ms))),
            h('span', null, h('small', null, '成功率'), h('b', null, percent(item.success_rate))),
            h('span', null, h('small', null, 'TPS'), h('b', null, tps(item.tps))),
            h('span', { class: 'rankings-perf-arrow', html: U.ic('chevron', 16) }));
        }))) : null);
  }

  function render() {
    var signedIn = Api.AUTH.isLogged();
    var storedPeriod = U.store.get('rankings_period', 'week');
    var period = PERIODS.some(function (item) { return item.key === storedPeriod; }) ? storedPeriod : 'week';
    var storedRefresh = Number(U.store.get('rankings_refresh_ms', 60000));
    var refreshMs = REFRESH_OPTIONS.some(function (item) { return item.value === storedRefresh; }) ? storedRefresh : 60000;
    var data = null, perf = null, perfDetailData = null, selectedModel = '', selectedGroup = '';
    var pending = false, perfPending = false, detailPending = false, updatedAt = 0;
    var requestToken = 0, perfToken = 0, detailToken = 0, timer = null;

    var state = h('div', { class: 'rankings-state', 'aria-live': 'polite' }, '正在加载平台数据…');
    var periodGroup = h('div', { class: 'rankings-periods', role: 'group', 'aria-label': '统计周期' });
    var refreshLabel = h('span');
    var refreshTrigger = h('button', {
      class: 'rankings-refresh-trigger', type: 'button',
      'aria-label': '自动刷新间隔', 'aria-haspopup': 'dialog',
      onclick: openRefresh
    }, refreshLabel, h('span', { html: U.ic('down', 16) }));
    var reload = h('button', {
      class: 'icon-btn', type: 'button', title: '刷新平台数据',
      'aria-label': '刷新平台数据', html: U.ic('refresh', 18),
      onclick: function () { load(true); }
    });
    var host = h('div', { class: 'page rankings-page' }, C.modelTabs('rankings'));
    var content = h('div', { class: 'rankings-content' });
    var trendHost = h('div');
    var modelRankHost = h('div');
    var vendorRankHost = h('div');
    var moversHost = h('div', { class: 'rankings-two-column' });
    var rankSummaryHost = h('div');
    var perfOverviewHost = h('div');
    var perfHost = h('div');
    var detailHost = h('div', { hidden: true });
    var controls = h('section', { class: 'rankings-controls' },
      h('div', { class: 'rankings-control-head' },
        h('div', { class: 'rankings-live-status' }, h('span', { class: 'rankings-live-dot' }), state),
        reload),
      periodGroup,
      h('div', { class: 'rankings-control-secondary' },
        h('span', null, '自动刷新'), refreshTrigger));
    host.appendChild(controls);
    host.appendChild(content);
    content.appendChild(rankSummaryHost);
    content.appendChild(panel('Token 趋势', '模型调用量随时间变化', trendHost));
    content.appendChild(panel('模型排行', '按 Token 消耗排序', modelRankHost));
    content.appendChild(panel('厂商排行', '市场份额与头部模型', vendorRankHost));
    content.appendChild(moversHost);
    content.appendChild(panel('平台性能', '基于真实请求观测', perfOverviewHost, 'LIVE'));
    content.appendChild(panel('模型性能', 'TTFT、延迟、成功率与 Output TPS', perfHost));
    content.appendChild(detailHost);

    PERIODS.forEach(function (item) {
      periodGroup.appendChild(h('button', {
        type: 'button', 'data-period': item.key, class: item.key === period ? 'active' : '',
        'aria-pressed': item.key === period ? 'true' : 'false',
        onclick: function () { selectPeriod(item.key); }
      }, item.label));
    });
    function refreshLabelText() {
      var option = REFRESH_OPTIONS.filter(function (item) { return item.value === refreshMs; })[0];
      return option ? option.label : '1 分钟';
    }
    function openRefresh() {
      var list = h('div', { class: 'rankings-refresh-options', role: 'listbox', 'aria-label': '自动刷新间隔' });
      REFRESH_OPTIONS.forEach(function (item) {
        var active = item.value === refreshMs;
        list.appendChild(h('button', {
          class: 'rankings-refresh-option' + (active ? ' active' : ''), type: 'button',
          role: 'option', 'aria-selected': active ? 'true' : 'false',
          onclick: function () {
            refreshMs = item.value; U.store.set('rankings_refresh_ms', refreshMs);
            refreshLabel.textContent = refreshLabelText(); dialog.close(); schedule();
          }
        }, item.label, active ? h('span', { html: U.ic('check', 17) }) : null));
      });
      var dialog = U.picker({ title: '自动刷新', body: list, actions: [{ label: '取消' }] });
    }
    function selectPeriod(next) {
      if (next === period) return;
      period = next; U.store.set('rankings_period', period);
      Array.prototype.forEach.call(periodGroup.querySelectorAll('[data-period]'), function (button) {
        var active = button.getAttribute('data-period') === period;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      load(true);
    }
    function active() { return App.isPageActive(host); }
    function schedule() {
      clearTimeout(timer);
      timer = null;
      if (!refreshMs || !active()) return;
      timer = setTimeout(function () { load(false); }, Math.max(0, refreshMs - (Date.now() - updatedAt)));
    }
    function paintRankings(result) {
      if (!result) return;
      data = result;
      var models = result.models || [];
      var vendors = result.vendors || [];
      var history = result.model_history || {};
      var points = history.points || [];
      var labels = [];
      points.forEach(function (point) {
        var label = point.label || (point.ts ? timestamp(point.ts) : '');
        if (labels.indexOf(label) < 0) labels.push(label);
      });
      var historyModels = history.models || [];
      var totalTokens = (historyModels.length ? historyModels : models).reduce(function (sum, item) {
        return sum + number(item.total !== undefined ? item.total : item.total_tokens);
      }, 0);
      var categoryCount = {};
      models.forEach(function (item) { if (item.category) categoryCount[item.category] = 1; });
      var topVendor = vendors[0];
      rankSummaryHost.innerHTML = '';
      rankSummaryHost.appendChild(h('section', { class: 'rankings-summary' },
        metric('总 Token', U.tokens(totalTokens), periodLabel(period).meta, 'bolt'),
        metric('上榜模型', U.num(models.length), Object.keys(categoryCount).length + ' 个类别', 'grid'),
        metric('厂商', U.num(vendors.length), topVendor ? '头部 ' + topVendor.vendor : '—', 'users'),
        metric('头部份额', topVendor ? share(topVendor.share) : '—', topVendor ? topVendor.top_model : '—', 'chart')));
      trendHost.innerHTML = '';
      if (!labels.length && points.length) {
        trendHost.appendChild(C.emptyState('趋势数据不完整', '', 'chart'));
      } else if (labels.length) {
        trendHost.appendChild(stackedChart(history, 'models', 'tokens', {
          title: '模型 Token 趋势',
          format: function (value) { return U.tokens(value); },
          empty: '暂无模型趋势'
        }));
      } else {
        trendHost.appendChild(C.emptyState('暂无趋势数据', '平台缓存更新后会自动显示', 'chart'));
      }
      modelRankHost.innerHTML = '';
      modelRankHost.appendChild(rankingRows(models, { kind: 'model', colors: modelColors(models), empty: '本周期暂无模型用量' }));
      vendorRankHost.innerHTML = '';
      vendorRankHost.appendChild(vendorDonut(vendors));
      vendorRankHost.appendChild(rankingRows(vendors, { kind: 'vendor', empty: '本周期暂无厂商用量' }));
      if ((result.vendor_history || {}).points && result.vendor_history.points.length) {
        vendorRankHost.appendChild(panel('厂商份额趋势', '市场份额随时间变化',
          stackedChart(result.vendor_history, 'vendors', 'share', {
            title: '厂商份额趋势',
            format: function (value) { return percent(value); }
          })));
      }
      moversHost.innerHTML = '';
      moversHost.appendChild(panel('上升榜', '排名提升', moverRows(result.top_movers, 'up')));
      moversHost.appendChild(panel('下降榜', '排名回落', moverRows(result.top_droppers, 'down')));
    }
    function paintPerf(data) {
      perfOverviewHost.innerHTML = '';
      var summaryNode = h('div', { class: 'rankings-performance' });
      summaryNode.appendChild(performanceOverview(data));
      var models = data && Array.isArray(data.models) ? data.models : [];
      var successKnown = models.filter(function (item) { return item.success_rate !== null; });
      var tpsKnown = models.filter(function (item) { return item.tps !== null; });
      successKnown.sort(function (a, b) { return number(b.success_rate) - number(a.success_rate); });
      tpsKnown.sort(function (a, b) { return number(b.tps) - number(a.tps); });
      summaryNode.appendChild(h('div', { class: 'rankings-performance-ranks' },
        h('div', null, h('strong', null, '成功率前列'),
          successKnown.slice(0, 5).map(function (item) {
            return h('div', { class: 'rankings-mini-row' }, h('span', null, item.model_name),
              h('b', null, percent(item.success_rate)));
          })),
        h('div', null, h('strong', null, 'TPS 前列'),
          tpsKnown.slice(0, 5).map(function (item) {
            return h('div', { class: 'rankings-mini-row' }, h('span', null, item.model_name),
              h('b', null, tps(item.tps)));
          }))));
      perfHost.innerHTML = '';
      if (perfOverviewHost !== perfHost) perfOverviewHost.appendChild(summaryNode);
      else summaryNode.appendChild(perfTable(models, selectModel));
      if (perfOverviewHost !== perfHost) perfHost.appendChild(perfTable(models, selectModel));
      if (selectedModel) detailHost.hidden = false;
    }
    function paintDetail(detail) {
      detailHost.hidden = false;
      detailHost.innerHTML = '';
      if (!detail) {
        detailHost.appendChild(panel('模型详情', selectedModel, C.emptyState('正在加载性能详情…', '', 'activity')));
        return;
      }
      if (!detail.summary || !detail.groups.length && !detail.series.length) {
        detailHost.appendChild(panel('模型详情', selectedModel, C.emptyState('暂无可用性能数据', '', 'activity')));
        return;
      }
      detailHost.appendChild(panel('模型详情', '来自平台真实调用观测',
        perfDetail(detail, selectGroup)));
    }
    function selectModel(model) {
      selectedModel = model;
      selectedGroup = '';
      detailToken++;
      paintDetail(null);
      loadDetail();
    }
    function selectGroup(group) {
      selectedGroup = group || '';
      detailToken++;
      loadDetail();
    }
    function loadDetail() {
      if (!selectedModel) return;
      var token = ++detailToken;
      detailPending = true;
      Api.perfMetrics(selectedModel, 24, selectedGroup, selectedGroup ? false : true).then(function (result) {
        if (token !== detailToken || !App.isPageRetained(host)) return;
        perfDetailData = result;
        paintDetail(result);
      }).catch(function () {
        if (token !== detailToken || !App.isPageRetained(host)) return;
        var heading = selectedGroup ? selectedGroup : selectedModel;
        detailHost.hidden = false;
        detailHost.innerHTML = '';
        detailHost.appendChild(panel(heading + ' · 性能详情', '', h('div', { class: 'dashboard-error' },
          '性能详情加载失败 ', h('button', { onclick: loadDetail }, '重试'))));
      }).then(function () {
        if (token === detailToken) detailPending = false;
      });
    }
    function loadPerf() {
      var token = ++perfToken;
      if (!perf) perfHost.innerHTML = '';
      perfPending = true;
      Api.perfMetricsSummary(24, false).then(function (result) {
        if (token !== perfToken || !App.isPageRetained(host)) return;
        perf = result;
        paintPerf(result);
        if (selectedModel) loadDetail();
      }).catch(function () {
        if (token !== perfToken || !App.isPageRetained(host) || perf) return;
        perfOverviewHost.innerHTML = '';
        perfHost.innerHTML = '';
        var error = h('div', { class: 'dashboard-error' }, '平台性能加载失败 ',
          h('button', { onclick: loadPerf }, '重试'));
        (perfOverviewHost.isConnected ? perfOverviewHost : perfHost).appendChild(error);
      }).then(function () {
        if (token === perfToken) perfPending = false;
      });
    }
    function loadPerfCards() {
      if (perf) {
        paintPerf(perf);
      } else {
        loadPerf();
      }
    }
    function load(manual) {
      clearTimeout(timer);
      if (pending) return;
      pending = true;
      reload.disabled = true;
      if (!data) state.textContent = '正在加载平台数据…';
      var token = ++requestToken;
      Api.rankings(period, !!manual).then(function (result) {
        if (token !== requestToken || !App.isPageRetained(host)) return;
        paintRankings(result);
        updatedAt = Date.now();
        state.textContent = (active() ? '实时 · ' : '') + '更新于 ' + timestamp(result.fetchedAt);
      }).catch(function (error) {
        if (token !== requestToken || !App.isPageRetained(host)) return;
        if (global.console) global.console.error('BearLab rankings render failed', error);
        if (data) {
          state.textContent = '更新失败，显示上次数据';
        } else {
          state.textContent = error && error.status === 401 ? '登录后查看平台数据' : '平台数据加载失败';
          content.innerHTML = '';
          if (error && error.status === 401) {
            showLoginGate();
          } else {
            content.appendChild(h('div', { class: 'dashboard-error' }, '暂时无法获取平台数据 ',
              h('button', { type: 'button', onclick: function () { load(true); } }, '重试')));
          }
        }
      }).then(function () {
        pending = false; reload.disabled = false;
        if (App.isPageRetained(host)) schedule();
      });
    }
    function showLoginGate() {
      content.innerHTML = '';
      content.appendChild(h('section', { class: 'rankings-login' },
        h('span', { class: 'rankings-login-icon', html: U.ic('lock', 24) }),
        h('strong', null, '登录后查看平台排行'),
        h('p', null, 'BearLab 的 Token 排行接口需要账号授权；性能观测仍可匿名查看。'),
        h('button', { class: 'btn btn-primary', type: 'button',
          onclick: function () { App.nextRoute = '#/rankings'; App.go('#/login'); } }, '登录')));
      perfOverviewHost = h('div');
      perfHost = h('div');
      content.appendChild(panel('平台性能', '无需登录的观测指标', perfOverviewHost, 'LIVE'));
      content.appendChild(panel('模型性能', 'TTFT、延迟、成功率与 Output TPS', perfHost));
      loadPerf();
    }
    function refreshOnLive(event) {
      if (!event || !event.detail || !App.isPageRetained(host)) return;
      if (!data || Date.now() - updatedAt >= 30000) load(false);
    }
    host.addEventListener('pp:page-activate', function () {
      if (Api.AUTH.isLogged()) {
        if (!updatedAt || Date.now() - updatedAt >= refreshMs) load(false);
        else schedule();
      }
      if (!perf) loadPerf();
    });
    host.addEventListener('pp:page-deactivate', function () { clearTimeout(timer); });
    host.addEventListener('pp:page-refresh', function () {
      if (Api.AUTH.isLogged()) load(true);
      loadPerf();
    });
    host.addEventListener('pp:page-dispose', function () {
      clearTimeout(timer);
      global.removeEventListener('pp:live-refreshed', refreshOnLive);
      requestToken++;
      perfToken++;
      detailToken++;
    });
    global.addEventListener('pp:live-refreshed', refreshOnLive);
    refreshLabel.textContent = refreshLabelText();
    if (signedIn) {
      load(false);
      loadPerfCards();
    } else {
      controls.hidden = true;
      showLoginGate();
    }
    return host;
  }

  global.PagesRankings = {
    render: render,
    duration: duration,
    percent: percent
  };
})(window);
