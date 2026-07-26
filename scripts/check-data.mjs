#!/usr/bin/env node
// 学校数据检查脚本
//
// 这是这个项目最重要的一道安全网：确保每一条学校信息都能追溯到出处，
// 并且没有过期到危险的程度。
//
// 本地运行：node scripts/check-data.mjs
// CI 里每次提交自动跑。

import { readFileSync, existsSync } from 'node:fs';

const 数据文件 = 'data/schools.csv';
const 必需列 = ['学校名称', '来源链接', '最后核实日期'];
const 提醒天数 = 180;   // 超过这么久没核实 → 提醒
const 严重天数 = 365;   // 超过这么久没核实 → 严重警告

/** 解析 CSV，支持双引号包裹的字段（字段里可以有逗号） */
function 解析CSV(文本) {
  const 行 = [];
  let 当前行 = [], 字段 = '', 引号内 = false;

  for (let i = 0; i < 文本.length; i++) {
    const c = 文本[i];
    if (引号内) {
      if (c === '"') {
        if (文本[i + 1] === '"') { 字段 += '"'; i++; }
        else 引号内 = false;
      } else 字段 += c;
    } else if (c === '"') {
      引号内 = true;
    } else if (c === ',') {
      当前行.push(字段); 字段 = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && 文本[i + 1] === '\n') i++;
      当前行.push(字段); 字段 = '';
      if (当前行.some(v => v.trim() !== '')) 行.push(当前行);
      当前行 = [];
    } else 字段 += c;
  }
  当前行.push(字段);
  if (当前行.some(v => v.trim() !== '')) 行.push(当前行);
  return 行;
}

const 错误 = [], 提醒 = [];

if (!existsSync(数据文件)) {
  console.error(`❌ 找不到数据文件：${数据文件}`);
  process.exit(1);
}

// 去掉 Excel 可能加的 BOM
const 行数据 = 解析CSV(readFileSync(数据文件, 'utf8').replace(/^﻿/, ''));

if (行数据.length < 1) {
  console.error(`❌ ${数据文件} 是空的`);
  process.exit(1);
}

const 表头 = 行数据[0].map(h => h.trim());
const 数据行 = 行数据.slice(1);

for (const 列名 of 必需列) {
  if (!表头.includes(列名)) 错误.push(`表头里缺少必需的一列：「${列名}」`);
}
if (错误.length) {
  console.error('❌ 数据文件的表头有问题：');
  错误.forEach(e => console.error(`   · ${e}`));
  process.exit(1);
}

const 今天 = new Date();
今天.setHours(0, 0, 0, 0);

数据行.forEach((行, 序号) => {
  const 行号 = 序号 + 2; // 表格里的实际行号（第 1 行是表头）
  const 取 = 列名 => (行[表头.indexOf(列名)] ?? '').trim();
  const 校名 = 取('学校名称');
  const 学校 = 校名 ? `「${校名}」` : '（这一行没填学校名）';

  for (const 列名 of 必需列) {
    if (!取(列名)) 错误.push(`第 ${行号} 行${学校}的「${列名}」是空的`);
  }

  const 链接 = 取('来源链接');
  if (链接 && !/^https?:\/\//.test(链接)) {
    错误.push(`第 ${行号} 行${学校}的来源链接不是一个网址：${链接}`);
  }

  const 核实日期 = 取('最后核实日期');
  if (核实日期) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(核实日期)) {
      错误.push(`第 ${行号} 行${学校}的最后核实日期格式不对（应该像 2026-07-26）：${核实日期}`);
    } else {
      const 日期 = new Date(`${核实日期}T00:00:00`);
      if (Number.isNaN(日期.getTime())) {
        错误.push(`第 ${行号} 行${学校}的最后核实日期不是一个真实的日期：${核实日期}`);
      } else if (日期 > 今天) {
        错误.push(`第 ${行号} 行${学校}的最后核实日期在未来：${核实日期}`);
      } else {
        const 天数 = Math.floor((今天 - 日期) / 86400000);
        if (天数 > 严重天数) {
          提醒.push(`🔴 ${学校}已经 ${天数} 天没核实了（超过一年），这条信息很可能已经不准了`);
        } else if (天数 > 提醒天数) {
          提醒.push(`🟡 ${学校}已经 ${天数} 天没核实了，建议去官网对一遍`);
        }
      }
    }
  }
});

console.log(`检查了 ${数据行.length} 所学校的数据\n`);

if (提醒.length) {
  console.log('需要留意：');
  提醒.forEach(w => console.log(`   ${w}`));
  console.log('');
}

if (错误.length) {
  console.error('❌ 发现问题，必须修好才能合并：\n');
  错误.forEach(e => console.error(`   · ${e}`));
  console.error(`\n改 ${数据文件} 这个文件就行。不确定怎么改就问技术顾问。`);
  process.exit(1);
}

console.log('✅ 学校数据检查通过');
console.log('   每一条都有来源链接和核实日期。');
