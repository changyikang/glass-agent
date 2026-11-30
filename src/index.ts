#!/usr/bin/env node
import { fileURLToPath } from "node:url";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { recordCall } from "./history.js";

type ToolArgs = Record<string, unknown>;
export type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
};

export type ToolDefinition = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** A realistic, valid set of arguments used to pre-fill the debug web page. */
  sample: ToolArgs;
  handler: (args: ToolArgs) => ToolResult;
};

const server = new Server(
  { name: "glass-agent", version: "1.2.0" },
  { capabilities: { tools: {} } }
);

export const tools: ToolDefinition[] = [
  {
    name: "vision_check_guide",
    description: "视力检查指南：按年龄段说明检查频率、重点项目、检查前准备和常见关注点。",
    inputSchema: {
      type: "object",
      properties: {
        age_group: {
          type: "string",
          enum: ["children", "adult", "senior"],
          description: "年龄段：children(6-18岁), adult(18-59岁), senior(60岁以上)",
        },
        concern: {
          type: "string",
          description: "关注点，可填写近视、散光、老花、弱视、干眼、隐形眼镜等",
        },
      },
      required: ["age_group"],
    },
    sample: { age_group: "adult", concern: "近视" },
    handler: handleVisionCheckGuide,
  },
  {
    name: "lens_recommendation",
    description: "镜片推荐：根据度数、散光、用途和预算给出折射率、材质、镀膜和选购建议。",
    inputSchema: {
      type: "object",
      properties: {
        sph: {
          type: "number",
          description: "球镜度数，单位D，如 -3.25。近视填负数，远视填正数。",
        },
        cyl: {
          type: "number",
          description: "柱镜度数，单位D，如 -0.75。无散光可不填。",
        },
        usage: {
          type: "string",
          enum: ["daily", "computer", "driving", "sports", "reading"],
          description: "主要场景：daily(日常), computer(电脑), driving(驾驶), sports(运动), reading(阅读)",
        },
        budget: {
          type: "string",
          enum: ["economy", "mid", "premium"],
          description: "预算：economy(经济), mid(中档), premium(高端)",
        },
      },
      required: ["sph", "usage", "budget"],
    },
    sample: { sph: -3.25, cyl: -0.75, usage: "computer", budget: "mid" },
    handler: handleLensRecommendation,
  },
  {
    name: "frame_selection_guide",
    description: "镜框选择指南：结合脸型、生活方式和度数深浅推荐框型、材质和尺寸思路。",
    inputSchema: {
      type: "object",
      properties: {
        face_shape: {
          type: "string",
          enum: ["oval", "round", "square", "heart", "oblong"],
          description: "脸型：oval, round, square, heart, oblong",
        },
        lifestyle: {
          type: "string",
          enum: ["professional", "casual", "active", "fashion"],
          description: "生活方式：professional(商务), casual(休闲), active(运动), fashion(时尚)",
        },
        prescription_strength: {
          type: "string",
          enum: ["low", "medium", "high"],
          description: "度数深浅：low(<300度), medium(300-600度), high(>600度)",
        },
      },
      required: ["face_shape", "lifestyle"],
    },
    sample: { face_shape: "round", lifestyle: "professional", prescription_strength: "medium" },
    handler: handleFrameSelectionGuide,
  },
  {
    name: "prescription_interpreter",
    description: "验光单解读：解释 SPH/CYL/AXIS/PD/ADD 的意义，并提示配镜风险点。",
    inputSchema: {
      type: "object",
      properties: {
        od_sph: { type: "number", description: "右眼球镜 OD SPH，单位D" },
        od_cyl: { type: "number", description: "右眼柱镜 OD CYL，单位D，可选" },
        od_axis: { type: "number", description: "右眼轴位 OD AXIS，0-180度，可选" },
        os_sph: { type: "number", description: "左眼球镜 OS SPH，单位D" },
        os_cyl: { type: "number", description: "左眼柱镜 OS CYL，单位D，可选" },
        os_axis: { type: "number", description: "左眼轴位 OS AXIS，0-180度，可选" },
        pd: { type: "number", description: "双眼瞳距 PD，单位mm，可选" },
        add: { type: "number", description: "老花附加度数 ADD，单位D，可选" },
      },
      required: ["od_sph", "os_sph"],
    },
    sample: {
      od_sph: -3,
      od_cyl: -0.75,
      od_axis: 90,
      os_sph: -2.75,
      os_cyl: -0.5,
      os_axis: 85,
      pd: 62,
    },
    handler: handlePrescriptionInterpreter,
  },
  {
    name: "progressive_lens_assessment",
    description: "渐进镜片适配评估：判断更适合单焦、办公镜还是渐进多焦点镜片。",
    inputSchema: {
      type: "object",
      properties: {
        age: {
          type: "number",
          description: "年龄，用于判断老花需求与适应预期",
        },
        near_difficulty: {
          type: "string",
          enum: ["none", "mild", "obvious"],
          description: "近距离阅读困难程度",
        },
        screen_hours: {
          type: "number",
          description: "日均电脑或平板使用时长，单位小时",
        },
        drive_frequency: {
          type: "string",
          enum: ["rare", "weekly", "daily"],
          description: "驾驶频率",
        },
        first_time_user: {
          type: "boolean",
          description: "是否第一次尝试多焦点镜片",
        },
      },
      required: ["age", "near_difficulty", "screen_hours", "drive_frequency", "first_time_user"],
    },
    sample: {
      age: 45,
      near_difficulty: "obvious",
      screen_hours: 7,
      drive_frequency: "weekly",
      first_time_user: true,
    },
    handler: handleProgressiveLensAssessment,
  },
  {
    name: "new_glasses_troubleshooting",
    description: "新眼镜不适排查：根据症状、佩戴时长和镜片类型判断是适应期还是需要复查。",
    inputSchema: {
      type: "object",
      properties: {
        symptom: {
          type: "string",
          enum: [
            "dizziness",
            "blur_distance",
            "blur_near",
            "headache",
            "double_vision",
            "nose_pain",
            "ear_pain",
            "slipping",
          ],
          description: "主要不适症状",
        },
        wear_days: {
          type: "number",
          description: "已经佩戴新眼镜多少天",
        },
        lens_type: {
          type: "string",
          enum: ["single_vision", "progressive", "office", "bifocal"],
          description: "镜片类型",
        },
        prescription_changed: {
          type: "boolean",
          description: "这次配镜度数是否有明显变化",
        },
      },
      required: ["symptom", "wear_days", "lens_type", "prescription_changed"],
    },
    sample: {
      symptom: "dizziness",
      wear_days: 3,
      lens_type: "progressive",
      prescription_changed: true,
    },
    handler: handleNewGlassesTroubleshooting,
  },
  {
    name: "shopping_links",
    description:
      "购物链接生成：把配镜建议转成可点击的电商搜索购买链接。传入若干中文商品关键词（如「1.67 非球面 防蓝光 镜片」「TR90 超轻 近视镜框」），返回每个关键词在京东、淘宝、拼多多的搜索链接，便于用户直接比价选购。",
    inputSchema: {
      type: "object",
      properties: {
        keywords: {
          type: "array",
          items: { type: "string" },
          description:
            "商品搜索关键词列表，建议每项包含关键规格，如折射率/材质/镀膜（镜片）或框型/材质（镜框）。",
        },
      },
      required: ["keywords"],
    },
    sample: { keywords: ["1.67 非球面 防蓝光 镜片", "TR90 超轻 近视镜框"] },
    handler: handleShoppingLinks,
  },
  {
    name: "lens_thickness_estimator",
    description:
      "镜片厚度估算：基于薄透镜矢高（sagitta）近似，按度数、折射率和镜圈宽度估算镜片最厚处（近视看边缘、远视看中心）的厚度与重量倾向，并判断是否值得提高折射率减薄。",
    inputSchema: {
      type: "object",
      properties: {
        sph: {
          type: "number",
          description: "球镜度数，单位D，如 -6.00。近视填负数，远视填正数。",
        },
        cyl: {
          type: "number",
          description: "柱镜度数，单位D，如 -1.00。无散光可不填。",
        },
        lens_index: {
          type: "string",
          enum: ["1.56", "1.60", "1.67", "1.74"],
          description: "镜片折射率：1.56 / 1.60 / 1.67 / 1.74",
        },
        frame_width: {
          type: "number",
          description: "镜圈水平宽度（镜腿上标注的“眼宽”数字），单位mm，常见 48-58，默认 52。",
        },
      },
      required: ["sph", "lens_index"],
    },
    sample: { sph: -6, cyl: -1, lens_index: "1.60", frame_width: 54 },
    handler: handleLensThicknessEstimator,
  },
  {
    name: "pupillary_distance_guide",
    description:
      "瞳距（PD）助手：网购配镜必填的瞳距参数解读与换算。可传入双眼瞳距，或分别传入左右单眼瞳距，工具会校验数值是否落在常见范围、互相核对、按工作距离折算近用瞳距，并给出左右不对称提醒和自测方法。",
    inputSchema: {
      type: "object",
      properties: {
        binocular_pd: {
          type: "number",
          description: "双眼瞳距（远用），单位mm，成人常见 54-74。与左右单眼瞳距至少提供一种。",
        },
        pd_right: {
          type: "number",
          description: "右眼单眼瞳距（瞳孔中心到鼻梁中线），单位mm。若填写需与 pd_left 一起提供。",
        },
        pd_left: {
          type: "number",
          description: "左眼单眼瞳距（瞳孔中心到鼻梁中线），单位mm。若填写需与 pd_right 一起提供。",
        },
        working_distance_cm: {
          type: "number",
          description: "近用工作距离，单位cm，用于折算近用瞳距，默认 40（常见阅读距离）。",
        },
      },
    },
    sample: { binocular_pd: 63, working_distance_cm: 40 },
    handler: handlePupillaryDistanceGuide,
  },
  {
    name: "lens_coating_advisor",
    description:
      "镜片镀膜与功能顾问：按用眼场景逐项判断「减反射绿膜、UV 防护、防蓝光、变色片、偏振太阳镜」值不值得为它多花钱，避免被过度推销。传入日均屏幕时长、户外/日晒频率、夜间驾驶频率等，返回每项功能的推荐等级、原因，以及一份「建议付费 / 可选 / 不必要」的购物清单。",
    inputSchema: {
      type: "object",
      properties: {
        screen_hours: {
          type: "number",
          description: "日均看屏幕（电脑/手机/平板）的时长，单位小时，0-18。",
        },
        outdoor_frequency: {
          type: "string",
          enum: ["rare", "sometimes", "often"],
          description: "户外/日晒暴露频率：rare(很少), sometimes(有时), often(经常)。",
        },
        night_driving: {
          type: "string",
          enum: ["none", "occasional", "frequent"],
          description: "夜间驾驶频率：none(基本不), occasional(偶尔), frequent(经常)。默认 none。",
        },
        light_sensitive: {
          type: "boolean",
          description: "是否对强光/眩光比较敏感（畏光、易被反光晃到）。默认 false。",
        },
        prefer_one_pair: {
          type: "boolean",
          description: "是否希望一副眼镜室内外通用（用于判断是否推荐变色片）。默认 false。",
        },
      },
      required: ["screen_hours", "outdoor_frequency"],
    },
    sample: {
      screen_hours: 9,
      outdoor_frequency: "sometimes",
      night_driving: "occasional",
      light_sensitive: false,
      prefer_one_pair: true,
    },
    handler: handleLensCoatingAdvisor,
  },
  {
    name: "myopia_control_guide",
    description:
      "青少年近视防控指南：根据孩子年龄、当前近视度数、近一年近视加深速度、父母近视情况和日均户外时长，评估近视进展风险，并按适配度排序给出干预手段（户外活动、科学用眼习惯、近视离焦框架镜、角膜塑形镜 OK 镜、低浓度阿托品），并说明各方案的适用条件与就医边界。仅为科普，用药与 OK 镜验配需到专业机构。",
    inputSchema: {
      type: "object",
      properties: {
        age: {
          type: "number",
          description: "孩子年龄（岁），3-18 的整数。",
        },
        current_sph: {
          type: "number",
          description:
            "当前近视球镜度数，单位D，近视填负数（如 -2.50）。大于 -0.50 视为尚未达到近视标准。",
        },
        annual_progression: {
          type: "number",
          description: "近一年近视加深的度数（正数，单位D/年，如 0.75）。不清楚可不填。",
        },
        parent_myopia: {
          type: "string",
          enum: ["none", "one", "both"],
          description: "父母近视情况：none(都不近视), one(一方近视), both(双方近视)。可不填。",
        },
        outdoor_hours: {
          type: "number",
          description: "孩子日均户外活动时长（小时，0-8）。可不填。",
        },
      },
      required: ["age", "current_sph"],
    },
    sample: {
      age: 9,
      current_sph: -1.5,
      annual_progression: 0.75,
      parent_myopia: "both",
      outdoor_hours: 0.5,
    },
    handler: handleMyopiaControlGuide,
  },
  {
    name: "anisometropia_guide",
    description:
      "屈光参差评估：输入左右眼球镜（及可选柱镜）度数，按等效球镜之差评估两眼屈光参差程度（无 / 轻度 / 中度 / 显著），估算框架镜下两眼视网膜影像大小差异（不等像 aniseikonia）与耐受边界，识别「一眼近视一眼远视」的混合性参差和柱镜差异过大等特殊情况，并给出框架镜 vs 隐形眼镜、逐步适应、儿童弱视预警等建议。仅供科普，具体以专业视光 / 眼科评估为准。",
    inputSchema: {
      type: "object",
      properties: {
        right_sph: {
          type: "number",
          description: "右眼(OD)球镜度数，单位D，近视填负数、远视填正数，如 -1.00。",
        },
        left_sph: {
          type: "number",
          description: "左眼(OS)球镜度数，单位D，近视填负数、远视填正数，如 -3.50。",
        },
        right_cyl: {
          type: "number",
          description: "右眼(OD)柱镜度数，单位D，负散光记法填负数，无散光可不填（默认0）。",
        },
        left_cyl: {
          type: "number",
          description: "左眼(OS)柱镜度数，单位D，负散光记法填负数，无散光可不填（默认0）。",
        },
      },
      required: ["right_sph", "left_sph"],
    },
    sample: { right_sph: -1, left_sph: -3.5, right_cyl: 0, left_cyl: -0.75 },
    handler: handleAnisometropiaGuide,
  },
  {
    name: "contact_lens_power",
    description:
      "框架镜度数换算隐形眼镜度数：按镜眼距（顶点距离，默认 12mm）做顶点补偿，把框架镜球镜（及可选柱镜）换算成贴近角膜的隐形眼镜等效光度，并按隐形常见的 0.25D 步进取整。说明为何高度数（约 ±4.00D 以上）必须补偿、低度数可直接沿用，散光可否折算等效球镜配普通球镜片，并提醒隐形还需基弧 / 直径 / 试戴等专业验配。仅供科普参考，不替代验光师验配。",
    inputSchema: {
      type: "object",
      properties: {
        sph: {
          type: "number",
          description: "框架镜球镜度数，单位D，近视填负数、远视填正数，如 -6.00。",
        },
        cyl: {
          type: "number",
          description: "框架镜柱镜度数，单位D，负散光记法填负数，无散光可不填（默认0）。",
        },
        vertex_distance_mm: {
          type: "number",
          description: "镜眼距（框架镜后顶点到角膜的距离），单位mm，常见 10-14，默认 12。",
        },
      },
      required: ["sph"],
    },
    sample: { sph: -6, cyl: -0.75, vertex_distance_mm: 12 },
    handler: handleContactLensPower,
  },
  {
    name: "reading_add_estimator",
    description:
      "老花（近附加 ADD）度数估算：随年龄增长调节力下降，40 岁后看近逐渐吃力。按年龄给出典型近附加（下加光）度数，并按实际工作距离（默认 40cm）做增减，可选传入看远球镜度数以算出「看近总度数 = 看远度数 + ADD」。说明老视机理、老花镜 / 渐进 / 办公镜片的选择，并按 0.25D 步进取整。仅供科普参考，最终度数以主觉验光和试戴为准。",
    inputSchema: {
      type: "object",
      properties: {
        age: {
          type: "number",
          description: "年龄（岁），整数。老视一般 40 岁后逐渐出现。",
        },
        working_distance_cm: {
          type: "number",
          description: "主要用眼（看近）距离，单位cm，常见看书 33-40、电脑 50-70，默认 40。",
        },
        distance_sph: {
          type: "number",
          description:
            "看远球镜度数，单位D，近视填负数、远视填正数（如 -2.00）；不填则只给近附加 ADD，不算看近总度数。",
        },
      },
      required: ["age"],
    },
    sample: { age: 50, working_distance_cm: 40, distance_sph: -2 },
    handler: handleReadingAddEstimator,
  },
  {
    name: "prescription_transpose",
    description:
      "散光记法转换（柱镜转换）：同一副镜片可以用「负柱镜」或「正柱镜」两种等价写法表示，验光单在验光师、医院、不同软件之间流转时常需要互换。按标准公式换算：新球镜 = 原球镜 + 原柱镜，新柱镜 = −原柱镜，新轴位 = 原轴位 ± 90°（落在 1–180° 内）。等效球镜（SPH + CYL/2）在转换前后保持不变，可用于自检。仅做记法换算与科普，不改变镜片本身，也不替代验光。",
    inputSchema: {
      type: "object",
      properties: {
        sph: {
          type: "number",
          description: "球镜度数 SPH，单位D，近视填负数、远视填正数，如 -2.00。",
        },
        cyl: {
          type: "number",
          description:
            "柱镜度数 CYL，单位D。负散光记法填负数（如 -0.75），正散光记法填正数；填 0 表示无散光（无需转换）。",
        },
        axis: {
          type: "number",
          description: "散光轴位 AXIS，0-180 度的整数。有散光（cyl≠0）时必填；无散光时不要填。",
        },
      },
      required: ["sph", "cyl"],
    },
    sample: { sph: -2, cyl: -0.75, axis: 180 },
    handler: handlePrescriptionTranspose,
  },
  {
    name: "frame_fit_calculator",
    description:
      "镜架尺寸适配（光心偏移评估）：镜架规格常写成「镜圈宽 A□鼻梁 DBL-镜腿」（如 52□18-140）。按盒式标注法，镜架几何中心距 = 镜圈宽 + 鼻梁，它与你的瞳距（PD）之差决定加工时每片镜片光心要移多少。给定镜圈宽度、鼻梁宽度和瞳距，本工具算出几何中心距、每片移心量与方向、粗略镜架正面宽度，并按移心量评估镜架是否贴合瞳距；若提供度数，用 Prentice 公式估算「若不移心」会产生的水平棱镜。仅做科普估算，实际加工以视光师现场测量为准。",
    inputSchema: {
      type: "object",
      properties: {
        lens_width: {
          type: "number",
          description: "镜圈宽度（镜片水平宽度 A / eye size），单位mm，常见 48-58，如 52。",
        },
        bridge: {
          type: "number",
          description: "鼻梁宽度（两镜片间距 DBL / bridge），单位mm，常见 14-22，如 18。",
        },
        pd: {
          type: "number",
          description: "佩戴者双眼远用瞳距 PD，单位mm，成人常见约 54-74，如 62。",
        },
        power: {
          type: "number",
          description:
            "单眼球镜（或等效球镜）度数，单位D，近视填负数、远视填正数（如 -4.00）；用于估算「不移心」会引入的水平棱镜，不填则跳过该估算。",
        },
        temple_length: {
          type: "number",
          description: "镜腿长度，单位mm，常见 135-150，仅用于展示规格，不参与计算。",
        },
      },
      required: ["lens_width", "bridge", "pd"],
    },
    sample: { lens_width: 52, bridge: 18, pd: 62, power: -4, temple_length: 140 },
    handler: handleFrameFitCalculator,
  },
  {
    name: "visual_acuity_converter",
    description:
      "视力记录法换算：视力表结果常见四种等价写法——小数记录法（decimal，如 1.0）、五分记录法 / 对数记录法（five_minute，如 5.0，中国 GB 标准）、Snellen 分数（snellen，如 20/20 或 6/6）、logMAR（如 0.00，科研常用）。本工具把任一种记法换算成其余三种，并给出该视力所处的大致水平。换算关系：五分 L = 5 + lg(小数)，logMAR = −lg(小数)，Snellen 分子/分母 = 分子 ÷ 小数。仅做记法换算与科普，不替代验光，也不代表屈光度数。",
    inputSchema: {
      type: "object",
      properties: {
        notation: {
          type: "string",
          enum: ["decimal", "five_minute", "logmar", "snellen"],
          description:
            "输入视力所用的记法：decimal(小数记录，如 1.0) / five_minute(五分记录/对数记录，如 5.0) / logmar(如 0.00) / snellen(分数，如 20/20，此时 value 填分母)。",
        },
        value: {
          type: "number",
          description:
            "视力数值：decimal 填小数视力(0.01–2.0)；five_minute 填五分值(3.0–5.5)；logmar 填 logMAR 值(-0.3–2.5)；snellen 填分数的分母（如 20/40 就填 40），分子由 snellen_numerator 决定。",
        },
        snellen_numerator: {
          type: "number",
          enum: [20, 6],
          description:
            "仅 Snellen 记法用：分子（测试距离），美制 20（英尺）或公制 6（米），默认 20。其它记法忽略。",
        },
      },
      required: ["notation", "value"],
    },
    sample: { notation: "decimal", value: 1.0 },
    handler: handleVisualAcuityConverter,
  },
  {
    name: "accommodation_amplitude",
    description:
      "调节幅度（Amplitude of Accommodation）评估：眼睛把焦点从远处调到近处的最大屈光能力称为调节力，随年龄下降是老视（老花）的根源。用 Hofstetter 经验公式按年龄估算最小 / 平均 / 最大调节幅度（最小 = 15 − 0.25×年龄，平均 = 18.5 − 0.30×年龄，最大 = 25 − 0.40×年龄，单位D），推算调节近点（眼睛能看清的最近距离）与「保留一半调节力做储备」时的舒适持续用眼最近距离；若提供实际工作距离，判断该距离的调节需求是否落在舒适储备之内，并在不足时给出建议近附加。仅供科普参考，实际以主觉验光和调节功能检查为准。",
    inputSchema: {
      type: "object",
      properties: {
        age: {
          type: "number",
          description: "年龄（岁），整数。调节力随年龄下降，约 40 岁后看近逐渐吃力。",
        },
        working_distance_cm: {
          type: "number",
          description:
            "主要用眼（看近）距离，单位cm，常见看书 33-40、电脑 50-70；不填则只给调节幅度与近点，不做该距离的舒适度判断。",
        },
      },
      required: ["age"],
    },
    sample: { age: 45, working_distance_cm: 33 },
    handler: handleAccommodationAmplitude,
  },
  {
    name: "sunglass_tint_guide",
    description:
      "太阳镜镜片色号（透光率）与颜色选择：按主要用光环境推荐镜片的过滤分类（ISO 12312-1 的 0–4 类，对应可见光透过率 VLT 由高到低），并结合是否畏光、是否用于驾驶、是否需要带度数，给出镜片颜色（灰 / 茶棕 / 墨绿 / 黄琥珀）、是否值得选偏光、变色片与带度数太阳镜的建议，同时提醒「镜片深浅 ≠ 防紫外线，任何太阳镜都应达到 UV400」。仅做选购科普，不替代验光与专业验配。",
    inputSchema: {
      type: "object",
      properties: {
        environment: {
          type: "string",
          enum: ["indoor_night", "overcast", "sunny", "bright", "snow_water"],
          description:
            "主要用光环境：indoor_night(室内/夜间/黄昏，几乎无强光) / overcast(阴天、多云、光线较弱的白天) / sunny(普通晴天、日常户外) / bright(强烈日照：正午、盛夏、海边城市) / snow_water(雪地、高原、水面、沙漠等极强反射光)。",
        },
        light_sensitivity: {
          type: "string",
          enum: ["normal", "high"],
          description:
            "对强光/眩光的敏感度：normal(一般) / high(畏光、易被强光晃)。high 会在推荐分类上再调深一档（封顶 4 类）。默认 normal。",
        },
        driving: {
          type: "boolean",
          description:
            "是否主要用于驾驶。白天驾驶时 4 类（极深）镜片透光过低、法规不允许，会自动改为 3 类；若环境选 indoor_night 则按夜间驾驶处理（只用无色/极浅片）。默认 false。",
        },
        has_prescription: {
          type: "boolean",
          description:
            "是否需要带度数（近视 / 散光 / 老花）。为 true 时补充带度数太阳镜、变色片、磁吸夹片等选配建议。默认 false。",
        },
      },
      required: ["environment"],
    },
    sample: { environment: "bright", light_sensitivity: "high", driving: true, has_prescription: true },
    handler: handleSunglassTintGuide,
  },
  {
    name: "lens_material_advisor",
    description:
      "镜片材料（基材）选择顾问：按度数、镜框类型（全框 / 半框 / 无框）、使用场景（日常 / 儿童 / 运动 / 安全防护 / 驾驶）与取舍偏好（均衡 / 最薄 / 最清晰 / 最轻），在 CR-39、Trivex、PC（聚碳酸酯）、1.60 / 1.67 / 1.74 高折射树脂、玻璃之间推荐镜片基材，综合抗冲击、阿贝数（边缘色散）、厚度与重量，给出首选材料、备选与不建议材料及原因。与只看减薄的 lens_thickness_estimator、只看镀膜的 lens_coating_advisor 互补。仅做选购科普，不替代专业验配。",
    inputSchema: {
      type: "object",
      properties: {
        sph: {
          type: "number",
          description: "球镜度数，单位D，如 -4.00。近视填负数，远视填正数。",
        },
        cyl: {
          type: "number",
          description: "柱镜度数，单位D，如 -1.00。无散光可不填（默认0）。",
        },
        frame_type: {
          type: "string",
          enum: ["full_rim", "half_rim", "rimless"],
          description:
            "镜框类型：full_rim(全框) / half_rim(半框，尼龙丝嵌入镜片沟槽) / rimless(无框，靠螺丝在镜片上钻孔固定)。无框 / 半框对材料韧性要求更高。默认 full_rim。",
        },
        usage: {
          type: "string",
          enum: ["general", "kids", "sports", "safety", "driving"],
          description:
            "使用场景：general(日常) / kids(儿童) / sports(运动) / safety(安全防护，如实验室 / 工地) / driving(以驾驶为主)。kids / sports / safety 会强制要求抗冲击材料。默认 general。",
        },
        priority: {
          type: "string",
          enum: ["balanced", "thinnest", "clarity", "lightweight"],
          description:
            "取舍偏好：balanced(均衡) / thinnest(尽量薄) / clarity(尽量清晰、少色散，看重阿贝数) / lightweight(尽量轻)。默认 balanced。",
        },
      },
      required: ["sph"],
    },
    sample: { sph: -4, cyl: -1, frame_type: "rimless", usage: "general", priority: "balanced" },
    handler: handleLensMaterialAdvisor,
  },
  {
    name: "clear_vision_range",
    description:
      "裸眼清晰视界估算（远点 / 近点）：根据裸眼屈光度（球镜，可含柱镜按等效球镜 SE = SPH + CYL/2）推算不戴镜时能看清的距离范围——近视的「远点」= 100 ÷ 近视度数(cm)，远点以外看远模糊、却能看清很近处；远视要动用调节力把焦点拉回。可选填年龄，按 Hofstetter 平均公式(调节幅度 ≈ 18.5 − 0.30×年龄)估算调节力，进而算出近点、以及「远视裸眼能否看清远处」。解释「为什么近视的人摘镜看手机反而清楚」。仅做科普，不替代专业验光。",
    inputSchema: {
      type: "object",
      properties: {
        sph: {
          type: "number",
          description: "裸眼球镜屈光度，单位D，近视填负数（如 -3.00）、远视填正数、正视填0。",
        },
        cyl: {
          type: "number",
          description:
            "柱镜度数，单位D，无散光可不填（默认0）。有散光时按等效球镜 SE = SPH + CYL/2 做粗略估算。",
        },
        age: {
          type: "number",
          description:
            "年龄（岁，整数），可选。用于按 Hofstetter 平均公式估算调节幅度，进而算出近点与远视代偿；不填则只给远点与定性说明。",
        },
      },
      required: ["sph"],
    },
    sample: { sph: -3, cyl: -0.5, age: 25 },
    handler: handleClearVisionRange,
  },
  {
    name: "near_acuity_converter",
    description:
      "近用视力（近视力表）记法换算：近视力卡常用三种写法——M 记法（m_unit，国际标准，1M 视标在 1 m 处张角 5′）、印刷点数（point，如 8pt）、以及直接的近视力小数（decimal）。本工具把任一写法按测试距离（默认 40cm）换算成其余写法与 Snellen / logMAR / 五分等效，并给出常用近视力对照表（含 Jaeger J 记法的近似）。核心换算：该距离近视力小数 = 测试距离(m) ÷ M 值，点数 ≈ M × 8。Jaeger 各家视力卡不统一，仅作近似参考。仅做记法换算与科普，不替代验光。",
    inputSchema: {
      type: "object",
      properties: {
        notation: {
          type: "string",
          enum: ["m_unit", "point", "decimal"],
          description:
            "输入近视力所用的记法：m_unit(M 记法，如 1.0 表示 1M) / point(印刷点数，如 8 表示 8pt) / decimal(直接给该距离的近视力小数，如 0.5)。",
        },
        value: {
          type: "number",
          description:
            "数值：m_unit 填 M 值(0.1–20)；point 填点数(1–160)；decimal 填近视力小数(0.01–2)。",
        },
        test_distance_cm: {
          type: "number",
          description:
            "近视力测试距离，单位cm，默认 40（常见近用参考距离）。该距离越远、同一 M 视标对应的视力越好（小数 = 距离m ÷ M）。范围 10–100。",
        },
      },
      required: ["notation", "value"],
    },
    sample: { notation: "m_unit", value: 1.0, test_distance_cm: 40 },
    handler: handleNearAcuityConverter,
  },
  {
    name: "prism_resolver",
    description:
      "棱镜合成与分解（Prentice 棱镜向量运算）：处方中的棱镜可拆成水平（基底朝鼻侧 base-in / 颞侧 base-out）与垂直（基底朝上 base-up / 下 base-down）两个分量，它们按向量相加。本工具两种模式：combine 把水平 + 垂直分量合成为单一「合棱镜」（大小 Δ 与基底方向角）；resolve 把一个合棱镜（大小 + 方向角）分解回水平、垂直分量。合成大小 = √(水平² + 垂直²)；方向角采用「颞侧(base-out)=0°、上=90°、鼻侧(base-in)=180°、下=270°，逆时针」的几何约定（临床 360° 基底记法左右眼不同，这里改用 in/out/up/down 分量表述避免歧义）。常用于合并两条处方棱镜、把斜向棱镜拆给磨房加工。仅做棱镜换算与科普，不替代验光与处方。",
    inputSchema: {
      type: "object",
      properties: {
        mode: {
          type: "string",
          enum: ["combine", "resolve"],
          description:
            "模式：combine(把水平+垂直分量合成为合棱镜) / resolve(把合棱镜分解为水平+垂直分量)。",
        },
        horizontal: {
          type: "number",
          description:
            "【combine】水平棱镜大小，单位Δ（棱镜度，≥0）；为 0 或不填表示无水平分量。范围 0–50。",
        },
        horizontal_base: {
          type: "string",
          enum: ["in", "out"],
          description:
            "【combine】水平棱镜基底方向：in=基底朝鼻侧(base-in)，out=基底朝颞侧(base-out)。当 horizontal>0 时必填。",
        },
        vertical: {
          type: "number",
          description:
            "【combine】垂直棱镜大小，单位Δ（≥0）；为 0 或不填表示无垂直分量。范围 0–50。",
        },
        vertical_base: {
          type: "string",
          enum: ["up", "down"],
          description:
            "【combine】垂直棱镜基底方向：up=基底朝上(base-up)，down=基底朝下(base-down)。当 vertical>0 时必填。",
        },
        magnitude: {
          type: "number",
          description:
            "【resolve】合棱镜大小，单位Δ（>0）。范围 0.01–50。",
        },
        angle: {
          type: "number",
          description:
            "【resolve】合棱镜方向角，单位度（0–360）。约定：颞侧 base-out=0°、上=90°、鼻侧 base-in=180°、下=270°，逆时针为正。",
        },
      },
      required: ["mode"],
    },
    sample: { mode: "combine", horizontal: 3, horizontal_base: "out", vertical: 4, vertical_base: "up" },
    handler: handlePrismResolver,
  },
  {
    name: "astigmatism_type_guide",
    description:
      "散光类型判定：根据球镜 SPH、柱镜 CYL 与轴位 AXIS，判断散光的「屈光类型」与「轴向规则」。屈光类型按两条主子午线光度的正负判定——两条都为负 = 复性近视散光，都为正 = 复性远视散光，一条为平光(0)另一条为负/正 = 单纯近视/远视散光，一正一负 = 混合散光。轴向规则按「负柱镜轴位」判定（取 ±30° 窗口）——轴位在 0–30° 或 150–180° = 顺规散光(with-the-rule)、60–120° = 逆规散光(against-the-rule)、其余 = 斜轴散光(oblique)。两条主子午线光度（SPH 与 SPH+CYL）在正/负柱镜记法下相同，判定结果与记法无关。仅做分类科普，不替代验光与诊断。",
    inputSchema: {
      type: "object",
      properties: {
        sph: {
          type: "number",
          description: "球镜度数 SPH，单位D，近视填负数、远视填正数，如 -2.00。",
        },
        cyl: {
          type: "number",
          description:
            "柱镜度数 CYL，单位D。负散光记法填负数（如 -1.00），正散光记法填正数；填 0 表示无散光。",
        },
        axis: {
          type: "number",
          description: "散光轴位 AXIS，0-180 度的整数。有散光（cyl≠0）时必填；无散光时不要填。",
        },
      },
      required: ["sph", "cyl"],
    },
    sample: { sph: -2, cyl: -1, axis: 180 },
    handler: handleAstigmatismTypeGuide,
  },
  {
    name: "progressive_fit_check",
    description:
      "渐进镜片装配高度评估：判断镜框在垂直方向是否「够高」装配渐进多焦点镜片。渐进片需要足够的装配高度（瞳孔中心到镜片最低缘的垂直距离）来容纳从看远到看近的过渡通道。常规（长通道）渐进最小约 18mm（舒适 ≥20mm）、短通道约 14mm（舒适 ≥16mm）、个性化/自由曲面约 13mm（舒适 ≥15mm）。可直接给实测装配高度 fitting_height，或给镜框高度 frame_b 由本工具粗估（≈ B/2 + 2mm）。给定目标设计 design 时评估其可行性与余量；不给时按「优先常规 > 短通道 > 个性化」推荐最合适的设计，装配高度过低（< 13mm）则建议换更高的镜框或改用单光/双光方案。仅做科普估算，实际装配高度须由视光师现场标记测量。",
    inputSchema: {
      type: "object",
      properties: {
        fitting_height: {
          type: "number",
          description:
            "装配高度（瞳孔中心到镜片最低缘的垂直距离），单位mm，常见 14-24，如 20。与 frame_b 至少提供一个；两者都给时以本值为准。",
        },
        frame_b: {
          type: "number",
          description:
            "镜框垂直方向镜圈内高度（盒式标注法的 B 值），单位mm，常见 28-42，如 36。未提供 fitting_height 时用它粗估装配高度（≈ B/2 + 2）。",
        },
        design: {
          type: "string",
          enum: ["standard", "short", "premium"],
          description:
            "想评估的渐进设计：standard(常规/长通道)、short(短通道)、premium(个性化/自由曲面)。不填则由工具推荐最合适的设计。",
        },
      },
    },
    sample: { fitting_height: 17, design: "standard" },
    handler: handleProgressiveFitCheck,
  },
  {
    name: "minimum_blank_size",
    description:
      "最小镜片毛坯直径（MBS）计算：加工时镜片要从一块圆形毛坯上切出，毛坯必须足够大，才能在把光心移到瞳孔位置后仍完整覆盖镜框形状。标准公式 MBS = 有效直径 ED + 2 × 每片移心量 + 加工余量（默认 2mm）；其中移心量 = (镜圈宽 A + 鼻梁 DBL) ÷ 2 − 瞳距 PD ÷ 2，取绝对值。给定镜圈宽度 A、鼻梁 DBL、瞳距 PD（可选有效直径 ED，或镜框高度 B 由本工具按盒对角线 √(A²+B²) 保守估算 ED），算出框几何中心距、每片移心量、所用 ED 与最小毛坯直径，并对照常见毛坯规格（65/70/75/80mm）判断是否容易获得；若提供手头毛坯直径 blank_diameter，则判断够不够用并给出余量。与 frame_fit_calculator（移心/棱镜）互补。仅做科普估算，实际加工以视光师/加工中心的 ED 实测为准。",
    inputSchema: {
      type: "object",
      properties: {
        frame_a: {
          type: "number",
          description: "镜圈宽度（镜片水平宽度 A / eye size），单位mm，常见 48-58，如 52。",
        },
        dbl: {
          type: "number",
          description: "鼻梁宽度（两镜片间距 DBL / bridge），单位mm，常见 14-22，如 18。",
        },
        pd: {
          type: "number",
          description: "佩戴者双眼远用瞳距 PD，单位mm，成人常见约 54-74，如 62。单眼瞳距按 PD÷2 估算。",
        },
        ed: {
          type: "number",
          description:
            "镜片有效直径 ED（盒式标注中心到镜圈最远缘距离的 2 倍），单位mm，常见 50-65；不填则由 frame_b 估算，再不填则用 A 粗估。",
        },
        frame_b: {
          type: "number",
          description:
            "镜框垂直方向镜圈内高度（盒式标注法 B 值），单位mm，常见 28-42；未提供 ed 时用它按盒对角线 √(A²+B²) 保守估算 ED。",
        },
        blank_diameter: {
          type: "number",
          description:
            "手头 / 打算使用的镜片毛坯直径，单位mm，常见 65/70/75/80；提供时判断是否够切这副镜架并给出余量。不填则只给所需最小直径。",
        },
        cut_allowance: {
          type: "number",
          description: "加工余量（防崩边 / 定位误差留量），单位mm，默认 2，通常 2-3。",
        },
      },
      required: ["frame_a", "dbl", "pd"],
    },
    sample: { frame_a: 54, dbl: 18, pd: 62, frame_b: 38, blank_diameter: 70 },
    handler: handleMinimumBlankSize,
  },
  {
    name: "vertical_imbalance_check",
    description:
      "近用垂直棱镜差（上下不平衡）评估：屈光参差者向下阅读时，视线落在镜片光心下方，两片各自按 Prentice 公式产生垂直棱镜（棱镜量 Δ = 向下移位量cm × 该子午线光度D）。因两眼垂直方向光度不同，两侧垂直棱镜不相等，形成需要垂直融像来克服的「差异棱镜」，过大时会在看书 / 看手机时引起眼疲劳、复视或串行。本工具按左右眼球镜 SPH（可含柱镜 CYL / 轴位 AXIS）算出各自垂直子午线光度（F_v = SPH + CYL·cos²(轴位)）、各眼在给定向下注视量（reading_drop，默认 8mm）下的垂直棱镜及基底方向，并给出两眼差异棱镜 = |F_v右 − F_v左| × 向下量(cm)，按经验阈值分级（<1Δ 多可耐受、1–1.5Δ 临界、≥1.5Δ 显著常需处理），并给出分开配近用镜 / 隐形眼镜 / 削底(slab-off) / 压贴棱镜等方案。水平方向因融像储备较大一般不计。仅做科普估算，不替代验光与双眼视功能评估。",
    inputSchema: {
      type: "object",
      properties: {
        right_sph: {
          type: "number",
          description: "右眼 OD 球镜 SPH，单位D，近视填负数、远视填正数，如 -1.00。范围 -30~30。",
        },
        left_sph: {
          type: "number",
          description: "左眼 OS 球镜 SPH，单位D，近视填负数、远视填正数，如 -3.00。范围 -30~30。",
        },
        right_cyl: {
          type: "number",
          description: "右眼柱镜 CYL，单位D，默认 0；非 0 时必须同时提供 right_axis。范围 -10~10。",
        },
        left_cyl: {
          type: "number",
          description: "左眼柱镜 CYL，单位D，默认 0；非 0 时必须同时提供 left_axis。范围 -10~10。",
        },
        right_axis: {
          type: "number",
          description: "右眼散光轴位 AXIS，0-180 度整数；right_cyl≠0 时必填，否则不要填。",
        },
        left_axis: {
          type: "number",
          description: "左眼散光轴位 AXIS，0-180 度整数；left_cyl≠0 时必填，否则不要填。",
        },
        reading_drop: {
          type: "number",
          description:
            "向下阅读时视线落点相对镜片光心的向下移位量，单位mm，默认 8（常见 8-10）。范围 0-20。",
        },
      },
      required: ["right_sph", "left_sph"],
    },
    sample: { right_sph: -1, left_sph: -3, reading_drop: 10 },
    handler: handleVerticalImbalanceCheck,
  },
  {
    name: "lens_tilt_compensation",
    description:
      "镜片倾斜（前倾角 / 面弯）引起的度数变化与补偿估算：镜片相对视线倾斜时，到达眼睛的「如戴」光度会发生变化——球镜略增强，并额外引入一个轴位与旋转轴平行的散光（斜向屈光 / Martin 公式）。前倾角（pantoscopic，镜片上缘向脸部倾斜，绕水平轴）引入轴位 180° 的散光；面弯 / 包裹角（faceform / wrap，常见于运动镜、太阳镜，绕垂直轴）引入轴位 90° 的散光。按镜片球镜光度 power、倾斜角 tilt_angle、倾斜类型 tilt_type（默认 pantoscopic）与折射率 index（默认 1.5）计算：等效球镜 S' = F·(1 + sin²θ/(2n))、引入散光 C' = S'·tan²θ（轴位随类型），给出如戴等效度数、与原度数的偏差、按经验阈值（引入散光 <0.12D 可忽略、0.12–0.25D 临界、≥0.25D 明显需补偿）的分级与建议。高度数、大面弯（运动 / 包裹型太阳镜）时偏差放大，高端 / 自由曲面镜片会做「如戴位置（position-of-wear）补偿」抵消。适度前倾角（约 8–12°）属正常设计。仅做科普估算，散光处方需按主子午线分别评估，实际以视光师与加工为准。",
    inputSchema: {
      type: "object",
      properties: {
        power: {
          type: "number",
          description:
            "镜片球镜光度 F，单位D，近视填负数、远视填正数，如 -4.00。散光处方可按某条主子午线光度分别评估。范围 -20~20。",
        },
        tilt_angle: {
          type: "number",
          description:
            "镜片相对视线的倾斜角 θ，单位度（°），如前倾角 10 或面弯 20。范围 0-40（0 表示不倾斜）。",
        },
        tilt_type: {
          type: "string",
          description:
            "倾斜类型：pantoscopic（前倾角，绕水平轴，引入轴位 180° 散光）/ faceform（面弯 / 包裹角，绕垂直轴，引入轴位 90° 散光）。默认 pantoscopic。",
        },
        index: {
          type: "number",
          description: "镜片折射率 n，如 1.50 / 1.60 / 1.67 / 1.74。默认 1.5。范围 1.4-1.9。",
        },
      },
      required: ["power", "tilt_angle"],
    },
    sample: { power: 6, tilt_angle: 20, tilt_type: "faceform", index: 1.6 },
    handler: handleLensTiltCompensation,
  },
  {
    name: "spectacle_magnification",
    description:
      "眼镜放大率（视网膜像放大 / 缩小）估算：框架镜会把视网膜上的像放大或缩小——这正是「远视（正镜）戴镜后眼睛显大、近视（负镜）戴镜后眼睛显小」的原因，也是两眼度数差（屈光参差）会引起不等像（aniseikonia）的根源。放大率 SM = 镜度因子 × 外形因子：镜度因子 PF = 1 / (1 − d·Fv)（d 为镜眼距 / 顶点距离，单位 m；Fv 为后顶点度数 D），外形因子 SF = 1 / (1 − (t/n)·F1)（t 为中心厚度 m，n 为折射率，F1 为前表面 / 基弧面度数 D）。给定球镜度数 power（必填）、镜眼距 vertex_distance（默认 12mm），可选前表面度数 base_curve 与中心厚度 center_thickness（两者齐备才计外形因子，否则只给镜度因子）、折射率 index（默认 1.5），输出放大率倍数、放大 / 缩小百分比与量级分级，并说明其与不等像、隐形眼镜换片的关系。正镜 SM>1（放大）、负镜 SM<1（缩小）。仅为科普估算，散光请按主子午线分别评估，两眼不等像评估请配合 anisometropia_guide。",
    inputSchema: {
      type: "object",
      properties: {
        power: {
          type: "number",
          description:
            "镜片后顶点球镜度数 Fv，单位 D，近视填负数、远视填正数，如 +4.00 或 -6.00。散光处方可按某条主子午线光度分别评估。范围 -20~20。",
        },
        vertex_distance: {
          type: "number",
          description:
            "镜眼距（顶点距离）d，镜片后表面到角膜的距离，单位 mm，默认 12。范围 0-20。隐形眼镜≈0。",
        },
        base_curve: {
          type: "number",
          description:
            "镜片前表面（基弧面）度数 F1，单位 D，通常为正值，如 +4.00 ~ +8.00。与 center_thickness 同时提供时才计入外形因子。范围 0-20。",
        },
        center_thickness: {
          type: "number",
          description:
            "镜片中心厚度 t，单位 mm，如 2.0。与 base_curve 同时提供时才计入外形因子。范围 0-15。",
        },
        index: {
          type: "number",
          description: "镜片折射率 n，如 1.50 / 1.60 / 1.67 / 1.74。默认 1.5。范围 1.4-1.9。",
        },
      },
      required: ["power"],
    },
    sample: { power: 5, vertex_distance: 12, base_curve: 7, center_thickness: 4, index: 1.5 },
    handler: handleSpectacleMagnification,
  },
  {
    name: "digital_eyestrain_guide",
    description:
      "数字视疲劳（电脑视觉综合征 CVS）自助评估与护眼建议：按日均屏幕时长、当前症状、是否规律休息、屏幕距离与年龄，估算视疲劳风险（低 / 中 / 高），并给出按「优先 / 建议 / 可选」分级的护眼措施——20-20-20 休息法、主动眨眼与干眼护理、屏幕距离与高度摆位、照明与反光控制、屈光矫正与办公 / 渐进镜片，以及何时需要就医的提示。这是一份用眼习惯层面的科普指南（与侧重镀膜选购的 lens_coating_advisor 互补），不替代专业眼科 / 视光检查。",
    inputSchema: {
      type: "object",
      properties: {
        screen_hours: {
          type: "number",
          description: "日均屏幕（电脑 / 手机 / 平板）使用时长，单位小时。范围 0-24。",
        },
        symptoms: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "dryness",
              "blur",
              "headache",
              "double_vision",
              "neck_shoulder",
              "tearing",
              "light_sensitive",
            ],
          },
          description:
            "当前症状，可多选：dryness(眼干涩/异物感), blur(视物模糊/聚焦变慢), headache(头痛/眉骨胀), double_vision(重影/复视), neck_shoulder(颈肩酸痛), tearing(流泪), light_sensitive(畏光)。无症状可不填。",
        },
        takes_breaks: {
          type: "boolean",
          description: "是否已规律休息（如遵循 20-20-20 法则、每小时起身活动）。默认否。",
        },
        screen_distance_cm: {
          type: "number",
          description: "眼睛到主屏幕的距离，单位 cm。范围 15-120。推荐约 50-70cm。可不填。",
        },
        age: {
          type: "number",
          description: "年龄，用于判断是否需结合老花（近附加）/ 办公 / 渐进镜片的提示。范围 5-120。可不填。",
        },
      },
      required: ["screen_hours"],
    },
    sample: {
      screen_hours: 9,
      symptoms: ["dryness", "blur", "neck_shoulder"],
      takes_breaks: false,
      screen_distance_cm: 40,
      age: 32,
    },
    handler: handleDigitalEyestrainGuide,
  },
  {
    name: "rx_tolerance_check",
    description:
      "配镜处方公差核验（ANSI Z80.1 / ISO 21987）：把「订单处方 ordered」与「到货实测 measured」逐项比对，按国际公差标准判断单片成镜度数是否合格。球镜 / 子午线公差按参考度数（两条主子午线中绝对值较大者）确定：≤ 6.50D 时 ±0.13D，> 6.50D 按 ±2%；柱镜公差按柱镜大小分段（≤ 2.00D ±0.13D、2.00–4.50D ±0.15D、> 4.50D ±4%）；柱镜轴位公差随柱镜增大而收紧（≤ 0.25D ±14°、≤ 0.50D ±7°、≤ 0.75D ±5°、≤ 1.50D ±3°、> 1.50D ±2°）；可选核验下加光 ADD（≤ 4.00D ±0.12D、> 4.00D ±0.18D）。比对前会把实测处方统一到订单的柱镜记法，故正 / 负柱镜记法不同不会误判。输出逐项偏差、对应公差与合格 / 超差判定及总结论。仅为按通用阈值的估算，正式验收以标准原文与焦度计为准。与 prescription_interpreter、prescription_transpose、frame_fit_calculator 互补。",
    inputSchema: {
      type: "object",
      properties: {
        ordered_sph: {
          type: "number",
          description: "订单（开具）球镜 SPH，单位 D，近视填负、远视填正，如 -4.00。范围 -30~30。",
        },
        ordered_cyl: {
          type: "number",
          description: "订单柱镜 CYL，单位 D，可正可负，无散光可不填（默认 0）。范围 -10~10。",
        },
        ordered_axis: {
          type: "number",
          description: "订单轴位 AXIS，整数 0-180，单位 °。订单有柱镜时必填、无柱镜时不要填。",
        },
        measured_sph: {
          type: "number",
          description: "到货实测球镜 SPH（焦度计读数），单位 D。范围 -30~30。",
        },
        measured_cyl: {
          type: "number",
          description:
            "到货实测柱镜 CYL，单位 D，可正可负，无散光可不填（默认 0）。记法可与订单不同，会自动统一后比对。范围 -10~10。",
        },
        measured_axis: {
          type: "number",
          description: "到货实测轴位 AXIS，整数 0-180，单位 °。实测有柱镜时必填、无柱镜时不要填。",
        },
        ordered_add: {
          type: "number",
          description: "订单下加光 ADD，单位 D，如 +2.00。需与 measured_add 同时提供才核验 ADD。范围 0-6。",
        },
        measured_add: {
          type: "number",
          description: "到货实测下加光 ADD，单位 D。需与 ordered_add 同时提供才核验 ADD。范围 0-6。",
        },
      },
      required: ["ordered_sph", "measured_sph"],
    },
    sample: {
      ordered_sph: -4,
      ordered_cyl: -1,
      ordered_axis: 180,
      measured_sph: -4,
      measured_cyl: -1,
      measured_axis: 178,
      ordered_add: 2,
      measured_add: 2,
    },
    handler: handleRxToleranceCheck,
  },
  {
    name: "base_curve_advisor",
    description:
      "镜片基弧（前表面曲率 / base curve）选择建议：best-form（矫正曲面）镜片把前表面弯度配到合适范围，能把透过镜片周边（斜向）视物时产生的斜向散光与度数误差降到最小——这正是同一度数要配特定基弧的原因。本工具用 Vogel 经验公式按等效球镜 SE（= SPH + CYL/2）估算理想前表面基弧：正镜（SE ≥ 0）理想基弧 ≈ SE + 6.00D，负镜（SE < 0）≈ SE/2 + 6.00D，再就近归到常见库存基弧档（0.5 / 2 / 4 / 6 / 8 / 10D）。输出推荐基弧、更平（更薄 / 更美观）的备选及其代价；若提供现戴 / 对比基弧 current_base_curve，会比较与 best-form 的偏差并提示换片的周边适应风险。基弧为前表面名义面度数（正值，越大越弯）。与 spectacle_magnification（外形因子用到前表面度数 F1）、lens_tilt_compensation、lens_thickness_estimator 互补。仅为经验估算，实际基弧还取决于厂家片型 / 非球面设计 / 加工，请以验光师与镜片厂商为准。",
    inputSchema: {
      type: "object",
      properties: {
        sph: {
          type: "number",
          description: "球镜 SPH，单位 D，近视填负、远视填正，如 -4.00 或 +3.00。范围 -30~30。",
        },
        cyl: {
          type: "number",
          description:
            "柱镜 CYL，单位 D，可正可负，无散光可不填（默认 0）；按等效球镜 SE = SPH + CYL/2 参与估算。范围 -10~10。",
        },
        current_base_curve: {
          type: "number",
          description:
            "现戴或拟用的前表面基弧面度数，单位 D（正值，越大越弯），如 4.00。提供后会与 best-form 推荐值比较偏差并提示适应风险。范围 0-20。可不填。",
        },
      },
      required: ["sph"],
    },
    sample: { sph: -4, cyl: -1, current_base_curve: 6 },
    handler: handleBaseCurveAdvisor,
  },
];

const toolMap = new Map(tools.map((tool) => [tool.name, tool]));

export function listTools(): Array<Omit<ToolDefinition, "handler">> {
  return tools.map(({ handler: _handler, ...tool }) => tool);
}

export function executeTool(name: string, args: unknown): ToolResult {
  const tool = toolMap.get(name);
  let result: ToolResult;

  if (!tool) {
    result = errorResult(`未知工具：${name}`);
  } else {
    try {
      result = tool.handler(ensureObject(args ?? {}));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      result = errorResult(message);
    }
  }

  recordCall(name, args, result);
  return result;
}

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: listTools(),
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  return executeTool(request.params.name, request.params.arguments);
});

function handleVisionCheckGuide(args: ToolArgs): ToolResult {
  const ageGroup = expectEnum(args, "age_group", ["children", "adult", "senior"]);
  const concern = optionalString(args, "concern");

  const guides: Record<string, string> = {
    children: `## 儿童视力检查指南（6-18岁）

**建议频率**
- 正常随访：每6-12个月一次
- 已有近视、散光或弱视治疗中：每3-6个月一次

**重点项目**
- 裸眼与矫正视力
- 电脑验光与主觉验光
- 眼位、双眼视功能
- 12岁以下或怀疑假性近视时做散瞳验光

**检查前准备**
- 检查当天减少长时间近距离用眼
- 带上旧眼镜和既往验光记录
- 如需散瞳，预留返程和休息时间`,
    adult: `## 成人视力检查指南（18-59岁）

**建议频率**
- 无明显不适：每1-2年一次
- 近视/散光/长期屏幕工作：每年一次
- 度数近期变化快、夜间眩光明显或头痛：尽快复查

**重点项目**
- 裸眼及矫正视力
- 电脑验光、主觉验光、双眼平衡
- 裂隙灯检查
- 高度近视或家族史人群增加眼压与眼底检查

**检查前准备**
- 软性隐形眼镜建议停戴至少24-72小时
- 检查前休息双眼，避免刚长时间开车或看屏幕
- 带上现有眼镜，便于对比旧处方`,
    senior: `## 老年视力检查指南（60岁以上）

**建议频率**
- 常规筛查：每6-12个月一次
- 有糖尿病、高度近视、青光眼或白内障风险：遵医嘱更密集随访

**重点项目**
- 远近视力和老花需求评估
- 眼压、裂隙灯、眼底检查
- 必要时增加 OCT、视野或白内障评估

**检查前准备**
- 带上所有在用眼镜
- 记录近期症状：眩光、视物变形、飞蚊或闪光
- 如需散瞳，当天避免自行驾车`,
  };

  const concernTips: Array<[string, string]> = [
    [
      "近视",
      `**近视相关**
- 儿童青少年重点看近视进展速度，不只看一次度数
- 高度近视建议把眼底检查列为常规项目`,
    ],
    [
      "散光",
      `**散光相关**
- 散光配镜除了度数，还要关注轴位是否稳定
- 散光较大时建议现场试戴，确认清晰度和眩晕感`,
    ],
    [
      "老花",
      `**老花相关**
- 需要同时评估远用、近用和中距离（电脑）需求
- 不是只测 ADD，还要结合工作距离选镜片方案`,
    ],
    [
      "弱视",
      `**弱视相关**
- 儿童要同时评估屈光参差、斜视和双眼视功能
- 弱视训练和复查频率通常比普通配镜更密集`,
    ],
    [
      "干眼",
      `**干眼相关**
- 先处理眼表状态，再决定最终处方更稳妥
- 检查当天避免长时间戴隐形眼镜或熬夜`,
    ],
    [
      "隐形",
      `**隐形眼镜相关**
- 需评估角膜状态、泪膜和佩戴习惯
- 隐形眼镜验配与框架眼镜处方不能简单等同`,
    ],
  ];

  const matchedTips = concern
    ? concernTips
        .filter(([keyword]) => concern.includes(keyword))
        .map(([, tip]) => tip)
    : [];

  const suffix =
    matchedTips.length > 0
      ? `\n\n${matchedTips.join("\n\n")}\n\n**提醒**\n最终处方应以现场主觉验光和试戴结果为准。`
      : `\n\n**提醒**\n如果近期出现视力突然下降、眼痛、闪光感或飞蚊骤增，应优先就医，不建议只做配镜咨询。`;

  return textResult(`${guides[ageGroup]}${suffix}`);
}

function handleLensRecommendation(args: ToolArgs): ToolResult {
  const sph = expectNumber(args, "sph", { min: -20, max: 12 });
  const cyl = optionalNumber(args, "cyl", { min: -8, max: 8 }) ?? 0;
  const usage = expectEnum(args, "usage", ["daily", "computer", "driving", "sports", "reading"]);
  const budget = expectEnum(args, "budget", ["economy", "mid", "premium"]);

  const meridianPower = Math.max(Math.abs(sph), Math.abs(sph + cyl));
  const sphericalEquivalent = sph + cyl / 2;

  const indexRecommendation =
    meridianPower <= 2
      ? "1.56：轻度度数够用，成本低"
      : meridianPower <= 4
        ? "1.60：大多数日常配镜的均衡选择"
        : meridianPower <= 6
          ? "1.67：中高度数更合适，厚度与重量明显更友好"
          : "1.74：超高度数可选，但价格更高、色散控制也更需要注意";

  const typeRecommendation: Record<string, Record<string, string>> = {
    daily: {
      economy: "非球面单光镜片，优先保证加工精度和基础防反射",
      mid: "品牌非球面单光镜片，兼顾清晰度和耐用性",
      premium: "自由曲面或个性化单光镜片，适合对边缘成像和佩戴体验要求高的人群",
    },
    computer: {
      economy: "单光镜片 + 优质防反射镀膜，先控制眩光",
      mid: "抗疲劳或轻办公型镜片，更适合长时间屏幕使用",
      premium: "办公专区镜片，覆盖屏幕和桌面阅读距离",
    },
    driving: {
      economy: "高透光率单光镜片 + 防反射镀膜，夜间驾驶更实用",
      mid: "高透光率镜片 + 更好的防眩镀膜，白天可另配偏光太阳镜",
      premium: "夜间清晰度更好的高端驾驶镜片方案，建议与日间太阳镜分开配置",
    },
    sports: {
      economy: "PC 或 Trivex 这类抗冲击材质，优先安全性",
      mid: "抗冲击材质 + 疏水防污镀膜，便于频繁清洁",
      premium: "运动专用曲面镜片，但需确认处方与镜框包裹角匹配",
    },
    reading: {
      economy: "近用单光镜片，适合固定阅读距离",
      mid: "近用单光或入门办公镜片，适合阅读兼顾电脑",
      premium: "办公镜或渐进镜片前的精细验配方案，适合近中距离切换多的人群",
    },
  };

  const coatingRecommendation: Record<string, string> = {
    economy: "优先选择防反射 + UV 防护。不要把“防蓝光”当成默认刚需。",
    mid: "防反射 + UV + 疏水防污，日常体验提升最明显。",
    premium: "在中档镀膜基础上，选择更耐磨、更稳定的高透方案。",
  };

  const budgetRange: Record<string, string> = {
    economy: "约 300-800 元/副镜片",
    mid: "约 800-2000 元/副镜片",
    premium: "约 2000 元以上/副镜片",
  };

  const usageWarnings: string[] = [];
  if (meridianPower >= 5) {
    usageWarnings.push("度数偏高，镜框尽量不要过大，否则边缘厚度和重量会明显增加。");
  }
  if (Math.abs(cyl) >= 2) {
    usageWarnings.push("散光较大，建议选择成像更稳的非球面或个性化设计，并现场试戴确认轴位适应。");
  }
  if (usage === "driving") {
    usageWarnings.push("偏光镜适合白天强光环境，不适合替代夜间驾驶的主力镜片。");
  }
  if (usage === "sports") {
    usageWarnings.push("如果是对抗性运动，普通日常镜框不够安全，优先选运动框和抗冲击材质。");
  }
  if (usage === "reading" && Math.abs(sphericalEquivalent) < 0.5) {
    usageWarnings.push("如果主要是中老年近距离吃力，建议补做 ADD 检查，而不是只按单纯近视/远视选镜片。");
  }

  return textResult(`## 镜片推荐

**处方概览**
- 球镜：${formatSignedDiopter(sph)}
- 柱镜：${cyl === 0 ? "无明显散光" : formatSignedDiopter(cyl)}
- 等效球镜：${formatSignedDiopter(sphericalEquivalent)}
- 参考最大子午线度数：${formatDiopter(meridianPower)}

**折射率建议**
- ${indexRecommendation}

**用途和预算匹配**
- ${typeRecommendation[usage][budget]}

**镀膜建议**
- ${coatingRecommendation[budget]}

**预算区间**
- ${budgetRange[budget]}

**额外提醒**
${renderBulletList(usageWarnings, "整体处方压力不大，优先保证验光准确和镜框尺寸合适。")}

**结论**
- 镜片选择先看处方和用途，再看预算；不要只盯着折射率。
- 最终成品效果还受镜框尺寸、瞳距、加工中心定位影响。`);
}

function handleFrameSelectionGuide(args: ToolArgs): ToolResult {
  const faceShape = expectEnum(args, "face_shape", ["oval", "round", "square", "heart", "oblong"]);
  const lifestyle = expectEnum(args, "lifestyle", ["professional", "casual", "active", "fashion"]);
  const prescriptionStrength =
    optionalEnum(args, "prescription_strength", ["low", "medium", "high"]) ?? "medium";

  const faceGuides: Record<
    string,
    {
      summary: string;
      recommend: string;
      avoid: string;
    }
  > = {
    oval: {
      summary: "脸部比例均衡，可用多数框型做风格表达。",
      recommend: "方框、矩形框、猫眼框都容易出效果。",
      avoid: "过宽或过高的超大框容易压脸。",
    },
    round: {
      summary: "面部线条偏柔和，适合用更利落的框型拉开轮廓。",
      recommend: "矩形框、带棱角的方框、眉线框。",
      avoid: "小圆框和过于圆润的框型。",
    },
    square: {
      summary: "下颌线和额角更分明，适合用曲线柔化。",
      recommend: "圆框、椭圆框、软边猫眼框。",
      avoid: "过硬朗的厚重方框。",
    },
    heart: {
      summary: "上庭视觉重量较强，适合把重心往下和中部拉。",
      recommend: "轻薄金属框、椭圆框、下缘更稳定的框型。",
      avoid: "上宽下窄、眉线过重的设计。",
    },
    oblong: {
      summary: "脸型偏长，适合增加横向存在感。",
      recommend: "镜圈高度适中的宽框、大一点的圆角方框。",
      avoid: "过窄、过小的细长框。",
    },
  };

  const lifestyleGuides: Record<string, string> = {
    professional: "优先稳定、耐看和易搭配，黑、枪灰、深棕、钛色最稳妥。",
    casual: "可以接受板材、透明灰、琥珀色等更轻松的风格。",
    active: "优先 TR90、钛或带防滑结构的全框，别把外观放在安全性前面。",
    fashion: "可以把框型作为造型重点，但仍要确认瞳距和镜圈尺寸是否适合处方。",
  };

  const prescriptionTips: Record<string, string[]> = {
    low: [
      "低度数可选范围最大，无框、半框、全框都能尝试。",
      "如果想要更轻，可以优先考虑钛架或轻板材。",
    ],
    medium: [
      "中度数建议优先全框或结构稳定的半框。",
      "镜圈不要过大，否则边缘厚度和重量会上来。",
    ],
    high: [
      "高度数优先小一些的全框，镜圈不宜过宽。",
      "尽量避开无框和超大框，成品外观和稳定性都更难控制。",
      "建议选有鼻托、方便微调前倾角和顶点距的镜架。",
    ],
  };

  const materialGuide = [
    "板材：造型感强，适合休闲和时尚风格。",
    "金属/钛：轻、精致、好调校，适合商务和长时间佩戴。",
    "TR90：弹性和耐冲击更好，适合运动或通勤。",
  ];

  return textResult(`## 镜框选择指南

**脸型判断**
- ${faceGuides[faceShape].summary}

**推荐方向**
- ${faceGuides[faceShape].recommend}

**尽量避开**
- ${faceGuides[faceShape].avoid}

**生活方式匹配**
- ${lifestyleGuides[lifestyle]}

**度数相关建议**
${prescriptionTips[prescriptionStrength].map((tip) => `- ${tip}`).join("\n")}

**材质参考**
${materialGuide.map((tip) => `- ${tip}`).join("\n")}

**试戴时重点**
- 鼻托或鼻梁接触是否稳、是否压痛
- 镜腿是否夹头或易滑落
- 眼睛是否处在镜圈相对居中的位置
- 高度数时，优先看成品厚度和重量，再看单纯外观`);
}

function handlePrescriptionInterpreter(args: ToolArgs): ToolResult {
  const odSph = expectNumber(args, "od_sph", { min: -20, max: 12 });
  const odCyl = optionalNumber(args, "od_cyl", { min: -8, max: 8 }) ?? 0;
  const odAxis = optionalNumber(args, "od_axis", { min: 0, max: 180, integer: true });
  const osSph = expectNumber(args, "os_sph", { min: -20, max: 12 });
  const osCyl = optionalNumber(args, "os_cyl", { min: -8, max: 8 }) ?? 0;
  const osAxis = optionalNumber(args, "os_axis", { min: 0, max: 180, integer: true });
  const pd = optionalNumber(args, "pd", { min: 45, max: 80 });
  const add = optionalNumber(args, "add", { min: 0.5, max: 3.5 });

  validateAxis("右眼", odCyl, odAxis);
  validateAxis("左眼", osCyl, osAxis);

  const odEquivalent = odSph + odCyl / 2;
  const osEquivalent = osSph + osCyl / 2;
  const anisometropia = Math.abs(odEquivalent - osEquivalent);

  const warnings: string[] = [];
  if (anisometropia >= 2) {
    warnings.push("双眼等效球镜相差较大，可能出现放大率差异、头晕或融合困难。");
  }
  if (Math.max(Math.abs(odEquivalent), Math.abs(osEquivalent)) >= 6) {
    warnings.push("属于中高度屈光不正，配镜建议重视镜框尺寸、折射率和眼底随访。");
  }
  if (Math.max(Math.abs(odCyl), Math.abs(osCyl)) >= 2) {
    warnings.push("散光较大时，轴位误差会更影响清晰度和舒适度。");
  }
  if (add !== undefined && add >= 1.5) {
    warnings.push("ADD 已不低，是否需要渐进或办公镜要结合工作距离来定。");
  }
  if (pd === undefined) {
    warnings.push("当前没有 PD，正式加工前仍需准确测量瞳距，尤其是高度数或渐进镜片。");
  }

  return textResult(`## 验光单解读

**字段含义**
- OD / OS：右眼 / 左眼
- SPH：球镜，近视通常记负数，远视记正数
- CYL：柱镜，也就是散光
- AXIS：散光轴位，0-180°
- PD：瞳距
- ADD：老花附加度数

**右眼**
- 处方：${renderPrescriptionLine(odSph, odCyl, odAxis)}
- 解读：${describeEye(odSph, odCyl)}
- 等效球镜：${formatSignedDiopter(odEquivalent)}

**左眼**
- 处方：${renderPrescriptionLine(osSph, osCyl, osAxis)}
- 解读：${describeEye(osSph, osCyl)}
- 等效球镜：${formatSignedDiopter(osEquivalent)}

**双眼对比**
- 等效球镜差值：${formatDiopter(anisometropia)}
- 判断：${anisometropia < 1 ? "双眼比较接近" : anisometropia < 2 ? "有一定差异，配镜要注意平衡" : "差异较大，适应风险更高"}

${pd !== undefined ? `**瞳距**\n- ${pd} mm\n` : ""}${add !== undefined ? `**ADD**\n- ${formatSignedDiopter(add)}，提示需要评估近用或多焦点方案\n` : ""}
**配镜提醒**
${renderBulletList(warnings, "当前没有特别突出的风险点，仍建议结合试戴与加工参数确认。")}

**结论**
- 验光单不是成品眼镜，最终还要结合试戴、瞳高、镜框参数和加工质量。`);
}

function handleProgressiveLensAssessment(args: ToolArgs): ToolResult {
  const age = expectNumber(args, "age", { min: 18, max: 90, integer: true });
  const nearDifficulty = expectEnum(args, "near_difficulty", ["none", "mild", "obvious"]);
  const screenHours = expectNumber(args, "screen_hours", { min: 0, max: 16 });
  const driveFrequency = expectEnum(args, "drive_frequency", ["rare", "weekly", "daily"]);
  const firstTimeUser = expectBoolean(args, "first_time_user");

  let recommendation = "";
  let fitReason = "";

  if (nearDifficulty === "none" && age < 40) {
    recommendation = "更适合单光镜片，不建议为了“预防”而直接上渐进。";
    fitReason = "目前近距离困难不明显，渐进的收益有限。";
  } else if (screenHours >= 6 && driveFrequency !== "daily") {
    recommendation = "优先考虑办公镜片，其次再看是否需要一副单独远用镜。";
    fitReason = "长时间看屏幕的人，中近距离视野通常比通用型渐进更重要。";
  } else if (nearDifficulty === "obvious" && age >= 42) {
    recommendation = "可以重点评估渐进多焦点镜片。";
    fitReason = "远近切换需求明确，渐进能减少频繁摘戴两副眼镜。";
  } else {
    recommendation = "处于单光、办公镜和渐进都可能合适的区间，需要按实际工作距离细化。";
    fitReason = "是否开车多、是否长时间看电脑，会显著影响方案选择。";
  }

  const cautions: string[] = [];
  if (firstTimeUser) {
    cautions.push("第一次用渐进或办公镜，建议预留 1-2 周适应期。");
  }
  if (driveFrequency === "daily") {
    cautions.push("如果每天开车，通道设计和远用区域要足够稳定，不能只追求近用舒适。");
  }
  if (screenHours >= 8) {
    cautions.push("重度屏幕使用者要特别关注中距离视野宽度，普通渐进不一定最舒服。");
  }
  if (age >= 55) {
    cautions.push("ADD 往往较高，对通道长度和佩戴参数更敏感，验配要细。");
  }

  return textResult(`## 多焦点适配评估

**初步结论**
- ${recommendation}

**原因**
- ${fitReason}

**你的使用画像**
- 年龄：${age} 岁
- 近距离吃力程度：${nearDifficulty === "none" ? "不明显" : nearDifficulty === "mild" ? "轻度" : "明显"}
- 日均屏幕时长：${screenHours} 小时
- 驾驶频率：${driveFrequency === "rare" ? "很少" : driveFrequency === "weekly" ? "每周" : "几乎每天"}
- 是否首次尝试：${firstTimeUser ? "是" : "否"}

**建议关注**
${renderBulletList(cautions, "目前没有明显的额外适配风险，但仍建议先试戴再定方案。")}

**下一步**
- 让验光师明确测量远用、阅读和电脑距离需求，再决定单光 / 办公镜 / 渐进。`);
}

function handleNewGlassesTroubleshooting(args: ToolArgs): ToolResult {
  const symptom = expectEnum(args, "symptom", [
    "dizziness",
    "blur_distance",
    "blur_near",
    "headache",
    "double_vision",
    "nose_pain",
    "ear_pain",
    "slipping",
  ]);
  const wearDays = expectNumber(args, "wear_days", { min: 0, max: 60, integer: true });
  const lensType = expectEnum(args, "lens_type", ["single_vision", "progressive", "office", "bifocal"]);
  const prescriptionChanged = expectBoolean(args, "prescription_changed");

  const symptomAdvice: Record<string, string> = {
    dizziness: "常见于度数变化、散光轴位变化、镜片中心点偏移或多焦点初期适应。",
    blur_distance: "先排查远用度数不足/过矫、瞳距瞳高偏差、镜框前倾角变化。",
    blur_near: "如果是中老年人，常见于 ADD 不足、工作距离不匹配或把远用镜当近用镜。",
    headache: "常见于过矫、双眼平衡问题、散光轴位不适或长时间勉强适应。",
    double_vision: "优先排查棱镜效应、瞳距偏差和双眼视问题，这类情况不要硬扛。",
    nose_pain: "多半是鼻托/鼻梁受力不均或镜框太重，不一定是处方问题。",
    ear_pain: "镜腿弯点和夹持力不合适，通常靠调架能改善。",
    slipping: "镜框重心、鼻托摩擦和镜腿包覆不足，需要做机械调校。",
  };

  const isLikelyAdaptation =
    (lensType === "progressive" || lensType === "office" || prescriptionChanged) && wearDays <= 14;

  const urgentFlags = symptom === "double_vision" || (symptom === "headache" && wearDays > 7);

  const actionItems: string[] = [];
  if (symptom === "nose_pain" || symptom === "ear_pain" || symptom === "slipping") {
    actionItems.push("先回店里做镜架调校，很多佩戴问题不需要重做镜片。");
  } else {
    actionItems.push("带着旧眼镜和验光单回店复查，对比新旧处方和加工参数。");
  }
  if (wearDays <= 3 && isLikelyAdaptation && !urgentFlags) {
    actionItems.push("在安全前提下可继续短时间逐步佩戴，不要一整天硬撑。");
  }
  if (lensType === "progressive") {
    actionItems.push("确认看远时从镜片上方区域看、看近时轻微下转眼位，而不是只转头。");
  }
  if (urgentFlags || wearDays > 14) {
    actionItems.push("如果复查后仍明显不适，需考虑重新验光或重做镜片。");
  }

  return textResult(`## 新眼镜不适排查

**症状判断**
- ${symptomAdvice[symptom]}

**当前情况**
- 已佩戴：${wearDays} 天
- 镜片类型：${renderLensType(lensType)}
- 本次度数是否有明显变化：${prescriptionChanged ? "是" : "否"}

**倾向判断**
- ${urgentFlags ? "不建议继续硬适应，应尽快复查。" : isLikelyAdaptation ? "有一定概率属于适应期，但仍需留意是否逐日改善。" : "更像是处方、加工或镜架参数问题，而不只是适应期。"}

**建议动作**
${actionItems.map((item) => `- ${item}`).join("\n")}

**复查时重点问什么**
- 瞳距、瞳高、散光轴位是否准确
- 镜框前倾角、顶点距、面弯是否与验配时一致
- 新旧处方差异是否超过正常适应范围`);
}

const shoppingPlatforms: Array<{ name: string; build: (keyword: string) => string }> = [
  { name: "京东", build: (kw) => `https://search.jd.com/Search?keyword=${encodeURIComponent(kw)}&enc=utf-8` },
  { name: "淘宝", build: (kw) => `https://s.taobao.com/search?q=${encodeURIComponent(kw)}` },
  { name: "拼多多", build: (kw) => `https://mobile.yangkeduo.com/search_result.html?search_key=${encodeURIComponent(kw)}` },
];

function handleShoppingLinks(args: ToolArgs): ToolResult {
  const raw = args["keywords"];
  if (!Array.isArray(raw)) {
    throw new Error("参数 keywords 必须是字符串数组");
  }
  const keywords = raw
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((item) => item.length > 0);
  if (keywords.length === 0) {
    throw new Error("参数 keywords 至少要包含一个非空关键词");
  }
  if (keywords.length > 8) {
    throw new Error("参数 keywords 一次最多支持 8 个");
  }

  const sections = keywords.map((keyword) => {
    const links = shoppingPlatforms.map((p) => `[${p.name}](${p.build(keyword)})`).join(" · ");
    return `**${keyword}**\n- ${links}`;
  });

  const text = [
    "## 🛒 购买链接",
    "以下链接会跳转到各平台的实时搜索结果，可直接点击比价选购：",
    "",
    sections.join("\n\n"),
    "",
    "> 链接为搜索入口，价格与款式以平台实时为准；请务必对照验光单核对度数后再下单。",
  ].join("\n");

  return textResult(text);
}

const LENS_INDICES = ["1.56", "1.60", "1.67", "1.74"] as const;

/** Sagitta-based estimate of a lens' thickest point (edge for minus, center for plus). */
function estimateThickest(power: number, refractiveIndex: number, effectiveDiameter: number, isPlus: boolean): { sag: number; thickest: number } {
  const r = effectiveDiameter / 2;
  const sag = (power * r * r) / (2000 * (refractiveIndex - 1));
  const base = isPlus ? 1.0 : 1.2;
  return { sag, thickest: base + sag };
}

/** The most cost-effective index for a given power, matching lens_recommendation's thresholds. */
function recommendedIndex(power: number): (typeof LENS_INDICES)[number] {
  if (power <= 2) {
    return "1.56";
  }
  if (power <= 4) {
    return "1.60";
  }
  if (power <= 6) {
    return "1.67";
  }
  return "1.74";
}

function thicknessRating(thickest: number): string {
  if (thickest < 2) {
    return "很薄";
  }
  if (thickest < 3.5) {
    return "较薄";
  }
  if (thickest < 5) {
    return "中等";
  }
  if (thickest < 7) {
    return "偏厚";
  }
  return "很厚";
}

function handleLensThicknessEstimator(args: ToolArgs): ToolResult {
  const sph = expectNumber(args, "sph", { min: -20, max: 12 });
  const cyl = optionalNumber(args, "cyl", { min: -8, max: 8 }) ?? 0;
  const lensIndex = expectEnum(args, "lens_index", LENS_INDICES);
  const frameWidth = optionalNumber(args, "frame_width", { min: 40, max: 70 }) ?? 52;

  const n = Number(lensIndex);
  const power = Math.max(Math.abs(sph), Math.abs(sph + cyl));
  const isPlus = sph > 0;
  const effectiveDiameter = frameWidth + 4; // 4mm 偏心余量：实际有效直径通常大于镜圈标称宽度

  const { thickest } = estimateThickest(power, n, effectiveDiameter, isPlus);
  const rating = thicknessRating(thickest);
  const thickestLabel = isPlus ? "中心最厚" : "边缘最厚";
  const lensTypeLabel = isPlus ? "远视 / 正镜片（中心厚、边缘薄）" : "近视 / 负镜片（中心薄、边缘厚）";

  const weightNote =
    thickest >= 5
      ? "偏厚，长时间佩戴重量感会比较明显，建议配合小镜框和更高折射率一起控制。"
      : thickest >= 3.5
        ? "中等，多数人佩戴可接受。"
        : "较轻薄，重量通常不是主要问题。";

  const rec = recommendedIndex(power);
  const chosenRank = LENS_INDICES.indexOf(lensIndex);
  const recRank = LENS_INDICES.indexOf(rec);

  let indexAdvice: string;
  if (chosenRank < recRank) {
    const upgraded = estimateThickest(power, Number(rec), effectiveDiameter, isPlus);
    const delta = thickest - upgraded.thickest;
    indexAdvice = `建议提高到 ${rec}：${thickestLabel}处约从 ${thickest.toFixed(1)} 降到 ${upgraded.thickest.toFixed(1)} mm（减薄约 ${delta.toFixed(1)} mm）。`;
  } else if (chosenRank > recRank && power < 2) {
    indexAdvice = `度数不高，选到 ${lensIndex} 更多是减重/美观考量，性价比一般，1.56 / 1.60 通常已足够。`;
  } else {
    indexAdvice = `当前折射率 ${lensIndex} 与度数基本匹配，可优先在镜框尺寸上再做优化。`;
  }

  return textResult(`## 镜片厚度估算

> 基于薄透镜矢高（sagitta）近似：最厚处 ≈ 基础厚度 + 功率 × 半径² / (2000 × (n−1))。用于横向比较不同折射率与镜框，实际成品还取决于加工工艺、瞳距偏心与镜片设计。

**输入参数**
- 球镜：${formatSignedDiopter(sph)}
- 柱镜：${cyl === 0 ? "无明显散光" : formatSignedDiopter(cyl)}
- 参考功率（最大子午线）：${formatDiopter(power)}
- 折射率：${lensIndex}（n = ${n}）
- 镜圈宽度：${trimTrailingZeros(frameWidth.toFixed(1))} mm（估算有效直径 ${trimTrailingZeros(effectiveDiameter.toFixed(1))} mm）

**估算结果**
- 镜片类型：${lensTypeLabel}
- ${thickestLabel}：约 ${thickest.toFixed(1)} mm（${rating}）
- 重量倾向：${weightNote}

**折射率建议**
- ${indexAdvice}

**实用提醒**
- 边缘/中心厚度对镜框尺寸非常敏感：镜圈越小、越贴合脸型，成品越薄越轻。
- 高度数尽量选全框，避开无框和超大框，边缘更好收。
- 折射率越高越薄，但材料密度也更高，减重幅度通常小于减薄幅度，别只盯着折射率。`);
}

/** 镜片平面到眼球旋转中心的近似距离（mm），用于把远用瞳距折算为近用瞳距。 */
const PD_ROTATION_CENTER_MM = 27;

function pdRangeNote(pd: number): string {
  if (pd < 54) {
    return "低于成人常见范围（约 54-74mm），如果不是儿童或小脸型，请重新测量确认。";
  }
  if (pd > 74) {
    return "高于成人常见范围（约 54-74mm），请重新测量确认，避免加工时光心定位偏差。";
  }
  return "落在成人常见范围（约 54-74mm）内。";
}

function handlePupillaryDistanceGuide(args: ToolArgs): ToolResult {
  const binocular = optionalNumber(args, "binocular_pd", { min: 40, max: 85 });
  const pdRight = optionalNumber(args, "pd_right", { min: 18, max: 45 });
  const pdLeft = optionalNumber(args, "pd_left", { min: 18, max: 45 });
  const workingDistanceCm = optionalNumber(args, "working_distance_cm", { min: 20, max: 100 }) ?? 40;

  const hasMono = pdRight !== undefined || pdLeft !== undefined;
  if (hasMono && (pdRight === undefined || pdLeft === undefined)) {
    throw new Error("单眼瞳距需要左右眼一起提供（pd_left 与 pd_right）");
  }
  if (binocular === undefined && !hasMono) {
    throw new Error("请至少提供双眼瞳距 binocular_pd，或同时提供左右单眼瞳距 pd_left 和 pd_right");
  }

  const monoSum = pdRight !== undefined && pdLeft !== undefined ? pdRight + pdLeft : undefined;
  const totalPd = binocular ?? monoSum!;

  const warnings: string[] = [];
  if (binocular !== undefined && monoSum !== undefined && Math.abs(binocular - monoSum) > 1.5) {
    warnings.push(
      `双眼瞳距 ${trimTrailingZeros(binocular.toFixed(1))}mm 与左右单眼之和 ${trimTrailingZeros(monoSum.toFixed(1))}mm 相差 ${trimTrailingZeros(Math.abs(binocular - monoSum).toFixed(1))}mm，请核对测量数据。`
    );
  }
  if (pdRight !== undefined && pdLeft !== undefined && Math.abs(pdRight - pdLeft) >= 3) {
    warnings.push(
      `左右单眼瞳距相差约 ${trimTrailingZeros(Math.abs(pdRight - pdLeft).toFixed(1))}mm，属于明显不对称，务必按单眼瞳距分别定位光心，不能简单平分双眼瞳距。`
    );
  }

  const displayRight = pdRight ?? totalPd / 2;
  const displayLeft = pdLeft ?? totalPd / 2;
  const monoSource = pdRight !== undefined ? "实测" : "由双眼瞳距均分估算，仅供参考";

  const workingDistanceMm = workingDistanceCm * 10;
  const nearPd = (totalPd * workingDistanceMm) / (workingDistanceMm + PD_ROTATION_CENTER_MM);
  const nearReduction = totalPd - nearPd;

  return textResult(`## 瞳距（PD）助手

> 瞳距（PD）指两眼瞳孔中心的水平距离，是网购或加工配镜时把镜片光心对准眼睛的关键参数。远用看远、近用（阅读）时双眼会内聚，近用瞳距会比远用略小。

**双眼瞳距（远用）**
- ${trimTrailingZeros(totalPd.toFixed(1))} mm${binocular === undefined ? "（由左右单眼相加得到）" : ""}
- ${pdRangeNote(totalPd)}

**单眼瞳距（左右）**
- 右眼 OD：约 ${trimTrailingZeros(displayRight.toFixed(1))} mm
- 左眼 OS：约 ${trimTrailingZeros(displayLeft.toFixed(1))} mm
- 来源：${monoSource}

**近用瞳距（工作距离 ${trimTrailingZeros(workingDistanceCm.toFixed(1))} cm）**
- 约 ${trimTrailingZeros(nearPd.toFixed(1))} mm（比远用约小 ${trimTrailingZeros(nearReduction.toFixed(1))} mm）
- 配单独的阅读镜或看渐进/办公镜的近用区时才需要用到，普通远用镜按远用瞳距即可。

**提醒**
${renderBulletList(warnings, "数值看起来正常，仍建议以视光师现场用瞳距仪测量为准。")}

**自测方法（应急，精度有限）**
- 对着镜子，把直尺贴在眉骨上，平视前方。
- 闭右眼，用左眼把尺子的 0 刻度对准右眼瞳孔中心。
- 保持尺子不动，闭左眼，用右眼读出左眼瞳孔中心对应的刻度，即为双眼瞳距。
- 建议重复 2-3 次取平均；高度数、渐进片和儿童配镜请以专业测量为准。`);
}

type CoatingTier = "must" | "optional" | "skip";
interface CoatingRec {
  name: string;
  tier: CoatingTier;
  verdict: string;
  reason: string;
}

const OUTDOOR_LABELS: Record<string, string> = {
  rare: "很少",
  sometimes: "有时",
  often: "经常",
};
const NIGHT_DRIVING_LABELS: Record<string, string> = {
  none: "基本不",
  occasional: "偶尔",
  frequent: "经常",
};

function handleLensCoatingAdvisor(args: ToolArgs): ToolResult {
  const screenHours = expectNumber(args, "screen_hours", { min: 0, max: 18 });
  const outdoor = expectEnum(args, "outdoor_frequency", ["rare", "sometimes", "often"]);
  const nightDriving = optionalEnum(args, "night_driving", ["none", "occasional", "frequent"]) ?? "none";
  const lightSensitive = optionalBoolean(args, "light_sensitive") ?? false;
  const preferOnePair = optionalBoolean(args, "prefer_one_pair") ?? false;

  const recs: CoatingRec[] = [];

  // 1. 基础膜层：几乎是现代树脂片的默认配置
  recs.push({
    name: "基础膜层（加硬耐磨 + 减反射绿膜 + 疏水防污）",
    tier: "must",
    verdict: "标配（默认就选）",
    reason:
      nightDriving !== "none"
        ? "减少镜片内外反光、提升通透度和夜间抗眩光，同时更耐刮、更好清洁；你经常夜间开车，减反射膜尤其能压低对向车灯的鬼影和光晕。"
        : "减少镜片内外反光、提升通透度，同时更耐刮、更好清洁，是现代树脂镜片的基础配置，几乎不用犹豫。",
  });

  // 2. UV 防护
  if (outdoor === "often") {
    recs.push({
      name: "UV 防护（UV400）",
      tier: "must",
      verdict: "强烈推荐",
      reason: "长期日晒会增加白内障、翼状胬肉等风险，经常在户外一定要确认镜片达到 UV400；太阳镜/变色片更要如此。",
    });
  } else if (outdoor === "sometimes") {
    recs.push({
      name: "UV 防护（UV400）",
      tier: "must",
      verdict: "推荐",
      reason: "紫外线防护属于低成本高收益，多数中高端树脂片本身就带 UV400，下单前确认参数即可。",
    });
  } else {
    recs.push({
      name: "UV 防护（UV400）",
      tier: "must",
      verdict: "标配（通常无需额外加价）",
      reason: "大部分树脂镜片出厂就阻隔 UV400，确认参数标注即可，不必为「UV 防护」单独加钱。",
    });
  }

  // 3. 防蓝光
  if (screenHours >= 8) {
    recs.push({
      name: "防蓝光膜",
      tier: "optional",
      verdict: "可选（重度屏幕使用者可考虑）",
      reason: "长时间看屏幕的人，防蓝光主要作用是主观上的对比度和舒适度，尤其晚上；但它并不能替代「调低亮度/色温 + 定时休息」，护眼作用别被夸大。",
    });
  } else if (screenHours >= 4) {
    recs.push({
      name: "防蓝光膜",
      tier: "optional",
      verdict: "可选",
      reason: "屏幕时间中等，防蓝光更多是心理和轻微舒适度收益，可按预算决定，不是刚需。",
    });
  } else {
    recs.push({
      name: "防蓝光膜",
      tier: "skip",
      verdict: "一般不需要",
      reason: "屏幕使用不多时，防蓝光膜的实际收益很小，还可能让镜片带轻微底色，通常不值得额外花钱。",
    });
  }

  // 4. 变色片（光致变色）
  if (preferOnePair && outdoor !== "rare") {
    recs.push({
      name: "变色片（光致变色）",
      tier: "optional",
      verdict: "推荐",
      reason: "你希望一副镜片室内外通用，又经常见光，变色片能省去换太阳镜的麻烦；注意它变色/褪色都需要时间，且在车内因挡风玻璃阻隔紫外线通常变色不明显。",
    });
  } else if (outdoor === "often" && lightSensitive) {
    recs.push({
      name: "变色片（光致变色）",
      tier: "optional",
      verdict: "推荐",
      reason: "你经常在户外又比较畏光，变色片能随光线自动调节；但室内会残留淡淡底色，介意的话可改配单独太阳镜。",
    });
  } else if (outdoor === "rare" && !preferOnePair) {
    recs.push({
      name: "变色片（光致变色）",
      tier: "skip",
      verdict: "一般不需要",
      reason: "户外时间少、也不追求一副通用，变色片的溢价通常用不上。",
    });
  } else {
    recs.push({
      name: "变色片（光致变色）",
      tier: "optional",
      verdict: "可选",
      reason: "介于需要与不需要之间：想省一副太阳镜可以上，但要接受变色有延迟、车内变色弱、室内有淡底色这几点。",
    });
  }

  // 5. 偏振太阳镜（单独一副）
  if (outdoor === "often") {
    recs.push({
      name: "偏振太阳镜（建议单独配一副）",
      tier: "must",
      verdict: "推荐",
      reason: "经常户外或白天开车，偏振能有效削掉水面、路面、雪地的反射眩光；注意偏振只适合白天，夜间开车不要戴，且可能影响部分液晶仪表/手机屏显示。",
    });
  } else if (outdoor === "sometimes" && lightSensitive) {
    recs.push({
      name: "偏振太阳镜（建议单独配一副）",
      tier: "optional",
      verdict: "可选",
      reason: "你有时户外且比较畏光，一副偏振太阳镜会很舒服；日常近视镜没必要做成偏振，分开配更灵活。",
    });
  } else {
    recs.push({
      name: "偏振太阳镜（建议单独配一副）",
      tier: "skip",
      verdict: "一般不需要",
      reason: "户外强光暴露不多时，普通防 UV 已足够，偏振太阳镜可等有需要时再单独配。",
    });
  }

  const cautions: string[] = [];
  if (nightDriving === "frequent") {
    cautions.push("夜间驾驶最关键的是干净的减反射膜；市面上的黄色「夜视 / 防远光」镜片会降低进光量，多数情况下并不推荐。");
  }
  if (screenHours >= 8) {
    cautions.push("长时间用屏幕，比防蓝光更有效的是调低屏幕亮度和色温、遵循 20-20-20 用眼法则（每 20 分钟看 20 英尺外 20 秒）并保证休息。");
  }
  if (lightSensitive && outdoor === "rare") {
    cautions.push("你畏光但户外不多，如果不适感明显，建议先做一次眼科检查排查干眼或其它眼表问题，而不是只靠镀膜解决。");
  }
  cautions.push("镀膜和功能再全也替代不了准确验光和合适镜框：先把度数、瞳距、镜框选对，再谈镀膜取舍。");

  const renderRec = (r: CoatingRec) => `- **${r.name}**：${r.verdict}\n  - ${r.reason}`;
  const namesByTier = (tier: CoatingTier) =>
    recs.filter((r) => r.tier === tier).map((r) => r.name.replace(/（.*）$/, "").trim());

  const mustList = namesByTier("must");
  const optionalList = namesByTier("optional");
  const skipList = namesByTier("skip");

  return textResult(`## 镜片镀膜与功能顾问

> 镀膜和功能是配镜里最容易被过度推销的部分。下面按你的用眼场景，逐项给出「值不值得为它多花钱」的判断，而不是一律都上。

**你的用眼画像**
- 日均屏幕时长：${trimTrailingZeros(screenHours.toFixed(1))} 小时
- 户外 / 日晒频率：${OUTDOOR_LABELS[outdoor]}
- 夜间驾驶：${NIGHT_DRIVING_LABELS[nightDriving]}
- 是否对强光 / 眩光敏感：${lightSensitive ? "是" : "否"}
- 是否希望一副镜片室内外通用：${preferOnePair ? "是" : "否"}

**逐项建议**
${recs.map(renderRec).join("\n")}

**建议为它们付费**
${renderBulletList(mustList, "暂无必须额外付费的项目。")}

**可以再考虑（按预算决定）**
${renderBulletList(optionalList, "暂无需要再权衡的可选项目。")}

**通常不必额外花钱**
${renderBulletList(skipList, "以上场景下没有明显不值得的项目。")}

**提醒**
${cautions.map((item) => `- ${item}`).join("\n")}`);
}

type MyopiaTier = "priority" | "consider" | "notyet";
interface MyopiaOption {
  name: string;
  tier: MyopiaTier;
  verdict: string;
  reason: string;
}

const PARENT_MYOPIA_LABELS: Record<string, string> = {
  none: "都不近视",
  one: "一方近视",
  both: "双方近视",
};

/** 按当前球镜度数给出近视程度描述（负数越小度数越高）。 */
function myopiaDegreeLabel(sph: number): string {
  if (sph > -0.5) {
    return "尚未达到近视标准（近视前期 / 远视储备阶段）";
  }
  if (sph > -3) {
    return "低度近视";
  }
  if (sph > -6) {
    return "中度近视";
  }
  return "高度近视（≤ -6.00D，需重视眼底随访）";
}

function handleMyopiaControlGuide(args: ToolArgs): ToolResult {
  const age = expectNumber(args, "age", { min: 3, max: 18, integer: true });
  const currentSph = expectNumber(args, "current_sph", { min: -15, max: 2 });
  const annualProgression = optionalNumber(args, "annual_progression", { min: 0, max: 3 });
  const parentMyopia = optionalEnum(args, "parent_myopia", ["none", "one", "both"]);
  const outdoorHours = optionalNumber(args, "outdoor_hours", { min: 0, max: 8 });

  const isMyopic = currentSph <= -0.5;
  const progText =
    annualProgression !== undefined
      ? `${trimTrailingZeros(annualProgression.toFixed(2))}D/年（近视加深）`
      : "未提供";
  const fastProgress = annualProgression !== undefined && annualProgression >= 0.5;

  // ---- 进展风险评分 ----
  let score = 0;
  const factors: string[] = [];
  if (isMyopic && age < 9) {
    score += 2;
    factors.push("发病年龄小（9 岁前已近视），进展风险显著偏高。");
  } else if (isMyopic && age < 12) {
    score += 1;
    factors.push("发病年龄偏小（12 岁前近视），仍需重点防控。");
  }
  if (annualProgression !== undefined) {
    if (annualProgression >= 1.0) {
      score += 2;
      factors.push(`近一年加深约 ${trimTrailingZeros(annualProgression.toFixed(2))}D，进展很快。`);
    } else if (annualProgression >= 0.5) {
      score += 1;
      factors.push(`近一年加深约 ${trimTrailingZeros(annualProgression.toFixed(2))}D，进展偏快。`);
    } else {
      factors.push(`近一年加深约 ${trimTrailingZeros(annualProgression.toFixed(2))}D，进展相对平稳。`);
    }
  }
  if (currentSph <= -6) {
    score += 2;
    factors.push("已属高度近视，眼底并发症风险更高。");
  } else if (currentSph <= -3) {
    score += 1;
    factors.push("已属中度近视。");
  }
  if (parentMyopia === "both") {
    score += 2;
    factors.push("父母双方均近视，遗传易感性较高。");
  } else if (parentMyopia === "one") {
    score += 1;
    factors.push("父母一方近视，有一定遗传倾向。");
  }
  if (outdoorHours !== undefined && outdoorHours < 1) {
    score += 1;
    factors.push("日均户外不足 1 小时，缺少最重要的保护因素。");
  } else if (outdoorHours !== undefined && outdoorHours >= 2) {
    score -= 1;
    factors.push("日均户外 2 小时以上，是重要的保护因素。");
  }
  if (score < 0) {
    score = 0;
  }
  const riskLevel = score >= 4 ? "高" : score >= 2 ? "中" : "低";

  // ---- 逐项方案 ----
  const options: MyopiaOption[] = [];

  // 1. 户外活动（基础，永远优先）
  options.push({
    name: "每天累计 2 小时以上户外活动",
    tier: "priority",
    verdict: outdoorHours !== undefined && outdoorHours < 2 ? "最该优先补上" : "保持",
    reason:
      outdoorHours !== undefined
        ? outdoorHours < 2
          ? `目前日均户外约 ${trimTrailingZeros(outdoorHours.toFixed(1))} 小时，证据最充分且几乎零成本，建议累计到每天 2 小时以上（自然光是关键，阴天也有效）。`
          : `目前日均户外约 ${trimTrailingZeros(outdoorHours.toFixed(1))} 小时，已达标，请继续保持——这是防控近视最基础也最有效的一环。`
        : "证据最充分且几乎零成本：保证每天累计 2 小时以上的户外活动，自然光是关键，阴天也有效。",
  });

  // 2. 科学用眼习惯（基础，永远优先）
  options.push({
    name: "科学用眼习惯",
    tier: "priority",
    verdict: "长期坚持",
    reason:
      "保持读写距离 33cm 以上、坐姿端正；遵循 20-20-20（每近距离用眼 20 分钟，看 20 英尺≈6 米外 20 秒）；保证读写照明充足、少用手机等小屏幕、保证充足睡眠。",
  });

  // 3. 近视离焦框架镜片
  if (isMyopic) {
    options.push({
      name: "近视离焦框架镜片（多区正向离焦等设计）",
      tier: "priority",
      verdict: "日常配镜首选",
      reason:
        "非侵入、佩戴门槛低，适合大多数需要戴镜的近视儿童；相比普通单光镜片有助于延缓进展，是日常眼镜的优先选择。",
    });
  } else {
    options.push({
      name: "近视离焦框架镜片（多区正向离焦等设计）",
      tier: "notyet",
      verdict: "暂不需要",
      reason:
        "目前尚未达到近视标准，普通监测即可；一旦确诊近视需要配镜，可优先选近视离焦设计而非普通单光片。",
    });
  }

  // 4. 角膜塑形镜（OK 镜，夜戴）
  if (age < 8) {
    options.push({
      name: "角膜塑形镜（OK 镜 / 夜戴）",
      tier: "notyet",
      verdict: "年龄偏小，暂不考虑",
      reason:
        "OK 镜通常建议 8 岁以上、能自己配合摘戴与护理的孩子，目前年龄偏小，先从户外和离焦框架镜入手。",
    });
  } else if (!isMyopic) {
    options.push({
      name: "角膜塑形镜（OK 镜 / 夜戴）",
      tier: "notyet",
      verdict: "尚不需要",
      reason: "尚未确诊近视或度数很低，暂不需要 OK 镜，先做好户外与用眼习惯、定期复查。",
    });
  } else if (currentSph < -6) {
    options.push({
      name: "角膜塑形镜（OK 镜 / 夜戴）",
      tier: "consider",
      verdict: "需专业评估（度数偏高）",
      reason:
        "度数偏高、超出 OK 镜常规适配范围（约 -1.00 ~ -6.00D），能否验配需由专业机构评估角膜曲率、厚度等条件后决定。",
    });
  } else {
    options.push({
      name: "角膜塑形镜（OK 镜 / 夜戴）",
      tier: "consider",
      verdict: fastProgress ? "很值得评估" : "可以考虑评估",
      reason:
        "夜间佩戴、白天可获得清晰裸眼视力，对延缓眼轴增长有较好证据；需到正规医疗机构验配，严格护理卫生并定期复查，谨防角膜感染。",
    });
  }

  // 5. 低浓度阿托品
  if (!isMyopic) {
    options.push({
      name: "低浓度阿托品滴眼液（如 0.01%）",
      tier: "notyet",
      verdict: "一般暂不用药",
      reason: "尚未近视时通常不用药，先把户外与用眼习惯做到位；是否需要请由眼科医生评估。",
    });
  } else {
    options.push({
      name: "低浓度阿托品滴眼液（如 0.01%）",
      tier: "consider",
      verdict: riskLevel === "高" || fastProgress ? "建议就诊咨询" : "可咨询医生",
      reason:
        riskLevel === "高" || fastProgress
          ? "进展较快，可就诊时咨询低浓度阿托品，需眼科医生评估并处方、定期随访；不建议自行购买使用。"
          : "低浓度阿托品是控制进展的选项之一，是否使用请由眼科医生评估，切勿自行购买或网购使用。",
    });
  }

  // ---- 提醒 ----
  const cautions: string[] = [];
  cautions.push(
    "角膜塑形镜（OK 镜）和低浓度阿托品都属于医疗行为，必须在正规眼科 / 视光机构验配、开具并定期随访，切勿自行购买或网购使用。"
  );
  cautions.push(
    "判断真性还是假性近视、评估是否用药，需要散瞳验光；建议每 3-6 个月复查一次，有条件时监测眼轴长度。"
  );
  if (!isMyopic) {
    cautions.push(
      "目前重点是「保住远视储备、别过早近视」——多户外、控制近距离用眼比急着配镜更重要。"
    );
  }
  if (currentSph <= -6 || riskLevel === "高") {
    cautions.push("高度近视要把眼底检查列为常规项目，警惕视网膜变性、裂孔等并发症。");
  }
  cautions.push("本工具只做科普参考，不替代医生诊断，具体方案请遵专业机构意见。");

  const renderOption = (o: MyopiaOption) => `- **${o.name}**：${o.verdict}\n  - ${o.reason}`;
  const namesByTier = (tier: MyopiaTier) => options.filter((o) => o.tier === tier).map((o) => o.name);

  return textResult(`## 青少年近视防控指南

> 近视防控的核心是「延缓进展、控制眼轴增长」，越早干预越好，且防控措施可以叠加使用。以下结合孩子的年龄、度数、进展速度、遗传与户外情况给出评估与方案，仅供科普参考。

**孩子情况**
- 年龄：${age} 岁
- 当前度数（球镜）：${formatSignedDiopter(currentSph)} —— ${myopiaDegreeLabel(currentSph)}
- 近一年加深：${progText}
- 父母近视：${parentMyopia !== undefined ? PARENT_MYOPIA_LABELS[parentMyopia] : "未提供"}
- 日均户外：${outdoorHours !== undefined ? `${trimTrailingZeros(outdoorHours.toFixed(1))} 小时` : "未提供"}

**进展风险评估**
- 综合判断：${riskLevel}风险
${renderBulletList(factors, "暂未发现突出的高危因素，继续保持良好用眼习惯和定期复查即可。")}

**逐项方案**
${options.map(renderOption).join("\n")}

**现在最该做的（优先）**
${renderBulletList(namesByTier("priority"), "暂无优先项。")}

**可结合专业机构评估**
${renderBulletList(namesByTier("consider"), "暂无需要评估的医疗方案。")}

**暂不需要 / 条件未到**
${renderBulletList(namesByTier("notyet"), "暂无。")}

**提醒**
${cautions.map((item) => `- ${item}`).join("\n")}`);
}

/** 框架镜下，每 1.00D 屈光参差引起的两眼视网膜影像大小差异（不等像）近似百分比。 */
const ANISEIKONIA_PERCENT_PER_DIOPTER = 1.5;
/** 一般人群对两眼影像大小差异（不等像）的大致耐受上限（百分比）。 */
const ANISEIKONIA_TOLERANCE_PERCENT = 5;

function anisometropiaLevel(seDiff: number): string {
  if (seDiff < 1) {
    return "无明显参差";
  }
  if (seDiff < 2) {
    return "轻度屈光参差";
  }
  if (seDiff < 3) {
    return "中度屈光参差";
  }
  return "显著屈光参差";
}

/** 隐形眼镜默认镜眼距（顶点距离，mm）。 */
const CONTACT_LENS_DEFAULT_VERTEX_MM = 12;
/** 超过该光度（|D|），框架镜与隐形眼镜的度数差异达到临床需要补偿的量级（约 0.25D 起）。 */
const CONTACT_LENS_SIGNIFICANT_D = 4;
/** 隐形眼镜常见的光度步进（D）。 */
const CONTACT_LENS_STEP_D = 0.25;

/** 顶点距离补偿：把框架镜某子午线光度换算为贴近角膜（隐形眼镜）的等效光度。d 为米。 */
function vertexCompensate(power: number, distanceMeters: number): number {
  return power / (1 - distanceMeters * power);
}

/** 按隐形眼镜常见步进（0.25D）取整。 */
function roundToContactStep(value: number): number {
  return Math.round(value / CONTACT_LENS_STEP_D) * CONTACT_LENS_STEP_D;
}

function handleContactLensPower(args: ToolArgs): ToolResult {
  const sph = expectNumber(args, "sph", { min: -30, max: 30 });
  const cyl = optionalNumber(args, "cyl", { min: -10, max: 10 }) ?? 0;
  const vertexMm =
    optionalNumber(args, "vertex_distance_mm", { min: 5, max: 20 }) ??
    CONTACT_LENS_DEFAULT_VERTEX_MM;
  const d = vertexMm / 1000;

  // 分别换算球镜子午线与「球镜+柱镜」子午线，再按步进取整重组球柱镜。
  const sphExact = vertexCompensate(sph, d);
  const cylMeridianExact = vertexCompensate(sph + cyl, d);
  const contactSph = roundToContactStep(sphExact);
  const contactCylMeridian = roundToContactStep(cylMeridianExact);
  const contactCyl = cyl === 0 ? 0 : contactCylMeridian - contactSph;

  // 最强子午线光度，用于判断是否需要补偿。
  const strongestPower = Math.max(Math.abs(sph), Math.abs(sph + cyl));
  const significant = strongestPower >= CONTACT_LENS_SIGNIFICANT_D;
  // 补偿量（球镜子午线上框架镜与隐形眼镜精确度数之差的绝对值）。
  const sphShift = Math.abs(sphExact - sph);

  // 等效球镜折算（低散光把隐形按球镜片配的常见做法）。
  const contactSE = roundToContactStep(vertexCompensate(sph + cyl / 2, d));

  const contactLine = renderPrescriptionLine(contactSph, contactCyl);

  const notes: string[] = [];
  if (significant) {
    notes.push(
      `框架镜最强子午线约 ${formatDiopter(strongestPower)}，已达到需要顶点补偿的量级：${
        sph < 0 ? "近视换算成隐形后度数会变浅" : "远视换算成隐形后度数会变深"
      }，补偿量约 ${formatDiopter(sphShift)}（球镜子午线）。直接照搬框架镜度数会${
        sph < 0 ? "过矫" : "欠矫"
      }。`
    );
  } else {
    notes.push(
      `框架镜最强子午线约 ${formatDiopter(strongestPower)}，未超过约 ${formatDiopter(
        CONTACT_LENS_SIGNIFICANT_D
      )}，顶点补偿量很小（不足半档），隐形眼镜通常可直接按框架镜度数选配。`
    );
  }
  if (cyl !== 0) {
    notes.push(
      `含散光：换算后柱镜约 ${formatSignedDiopter(
        contactCyl
      )}。散光隐形（Toric / 散光片）度数、轴位步进有限，验配更复杂；低散光（约 ≤0.75D）常折算成等效球镜配普通球镜片——等效球镜隐形约为 ${formatSignedDiopter(
        contactSE
      )}。`
    );
  }

  return textResult(`## 隐形眼镜度数换算（顶点距离补偿）

> 框架镜离眼约 ${trimTrailingZeros(
    vertexMm.toFixed(0)
  )}mm，隐形眼镜贴在角膜上，同一屈光需求所需的镜片光度并不相同。度数越高，差异越大。换算公式：F_隐形 = F_框架 ÷ (1 − d × F_框架)，d 为镜眼距（米）。以下为科普估算，实际以专业验配为准。

**输入（框架镜）**
- 处方：${renderPrescriptionLine(sph, cyl)}（${describeEye(sph, cyl)}）
- 镜眼距：${trimTrailingZeros(vertexMm.toFixed(0))} mm

**换算结果（隐形眼镜，按 ${trimTrailingZeros(
    CONTACT_LENS_STEP_D.toFixed(2)
  )}D 步进取整）**
- 隐形眼镜光度：**${contactLine}**${
    cyl !== 0 ? `\n- 折算等效球镜（低散光配球镜片时）：约 ${formatSignedDiopter(contactSE)}` : ""
  }

**说明**
${renderBulletList(notes, "换算完成。")}

**提醒**
- 隐形眼镜验配除光度外还需确定基弧（BC）、直径（DIA）、品牌和现场试戴，本工具只做光度换算。
- 首次配戴或更换品牌请到专业机构验配，并规范护理、控制配戴时长，出现红痛畏光要及时停戴就医。
- 本工具只做科普参考，不替代验光师 / 医生。`);
}

function handleAnisometropiaGuide(args: ToolArgs): ToolResult {
  const rightSph = expectNumber(args, "right_sph", { min: -30, max: 30 });
  const leftSph = expectNumber(args, "left_sph", { min: -30, max: 30 });
  const rightCyl = optionalNumber(args, "right_cyl", { min: -10, max: 10 }) ?? 0;
  const leftCyl = optionalNumber(args, "left_cyl", { min: -10, max: 10 }) ?? 0;

  const rightSE = rightSph + rightCyl / 2;
  const leftSE = leftSph + leftCyl / 2;
  const seDiff = Math.abs(rightSE - leftSE);
  const sphDiff = Math.abs(rightSph - leftSph);
  const cylDiff = Math.abs(rightCyl - leftCyl);

  const level = anisometropiaLevel(seDiff);
  const imageDiffPercent = seDiff * ANISEIKONIA_PERCENT_PER_DIOPTER;

  // 一眼偏近视、一眼偏远视（混合性屈光参差 / antimetropia）
  const antimetropia =
    (rightSE <= -0.5 && leftSE >= 0.5) || (rightSE >= 0.5 && leftSE <= -0.5);

  let advice: string;
  switch (level) {
    case "无明显参差":
      advice = "两眼度数接近，屈光参差不明显，按验光度数配框架镜通常没有额外适应问题。";
      break;
    case "轻度屈光参差":
      advice =
        "轻度参差，绝大多数人配框架镜可以正常适应，初期偶有轻微不适；建议左右镜片选同一系列 / 折射率，一次配齐、连续佩戴适应。";
      break;
    case "中度屈光参差":
      advice =
        "中度参差，多数人可逐步适应框架镜，但初期可能出现头晕、走路踩空感、立体感变化；建议连续佩戴适应，对影像不等敏感者可考虑隐形眼镜（镜眼距贴近角膜，两眼放大差异更小）。";
      break;
    default:
      advice =
        "显著参差，框架镜下两眼影像不等明显，容易头晕、融像困难，建议优先考虑隐形眼镜，或到专业机构做双眼视功能与屈光手术评估。";
  }

  const notes: string[] = [];
  if (antimetropia) {
    notes.push(
      "属于「混合性屈光参差」（一眼偏近视、一眼偏远视），两眼调节需求方向相反，框架镜适应通常更难，更建议专业验配与现场试戴。"
    );
  }
  if (cylDiff >= 1.5) {
    notes.push(
      `两眼柱镜相差约 ${formatDiopter(cylDiff)}，除放大差异外还可能带来子午线方向上的影像倾斜 / 畸变，配镜后务必现场试戴确认清晰度与舒适度。`
    );
  }
  if (imageDiffPercent > ANISEIKONIA_TOLERANCE_PERCENT) {
    notes.push(
      `估算两眼影像大小差异约 ${trimTrailingZeros(imageDiffPercent.toFixed(1))}%，已超过一般耐受上限（约 ${ANISEIKONIA_TOLERANCE_PERCENT}%），框架镜眩晕 / 融像困难的风险较高。`
    );
  }
  if (seDiff >= 2) {
    notes.push(
      "儿童若存在中度以上屈光参差，是弱视和双眼视异常的高危因素，须尽早到眼科 / 视光机构检查，不要仅凭本工具判断。"
    );
  }

  return textResult(`## 屈光参差评估

> 屈光参差指两眼屈光度数不一致。以「等效球镜（SE = 球镜 + 柱镜÷2）」之差衡量：差异越大，框架镜下两眼视网膜影像大小差异（不等像 aniseikonia）越明显，越容易头晕、融像困难。以下为科普估算，实际以专业验光和试戴为准。

**双眼度数**
- 右眼 OD：${renderPrescriptionLine(rightSph, rightCyl)}（等效球镜 ${formatSignedDiopter(rightSE)}）
- 左眼 OS：${renderPrescriptionLine(leftSph, leftCyl)}（等效球镜 ${formatSignedDiopter(leftSE)}）

**参差分析**
- 等效球镜差：${formatDiopter(seDiff)} → **${level}**
- 球镜差：${formatDiopter(sphDiff)}；柱镜差：${formatDiopter(cylDiff)}
- 框架镜下估算影像大小差异：约 ${trimTrailingZeros(imageDiffPercent.toFixed(1))}%（一般耐受上限约 ${ANISEIKONIA_TOLERANCE_PERCENT}%）

**建议**
- ${advice}

**特别提示**
${renderBulletList(notes, "未发现额外的特殊风险；仍建议以专业验光和现场试戴结果为准。")}

**提醒**
- 影像差异百分比为经验估算（约每 1.00D 参差对应 ${trimTrailingZeros(ANISEIKONIA_PERCENT_PER_DIOPTER.toFixed(1))}% 放大差异），实际还取决于镜片基弯、镜眼距和验配方式。
- 隐形眼镜贴近角膜、镜眼距更小，通常能显著减小两眼放大差异，是较大屈光参差的常见方案，但需专业验配。
- 本工具只做科普参考，不替代医生诊断。`);
}

/** 近附加（ADD）常见的度数步进（D）。 */
const READING_ADD_STEP_D = 0.25;
/** 近附加的参考工作距离（cm）：年龄经验表按此距离标定。 */
const READING_ADD_REFERENCE_CM = 40;
/** 近附加的常见上限（D），超过后单副老花镜的清晰景深过窄，一般不再加大。 */
const READING_ADD_MAX_D = 3.5;
/** 老视一般开始出现的年龄（岁）。 */
const PRESBYOPIA_ONSET_AGE = 40;

/** 按 0.25D 步进取整。 */
function roundToReadingStep(value: number): number {
  return Math.round(value / READING_ADD_STEP_D) * READING_ADD_STEP_D;
}

/** 按年龄给出 40cm 参考距离下的典型近附加（下加光）度数（D）。 */
function ageBaseAdd(age: number): number {
  if (age < PRESBYOPIA_ONSET_AGE) return 0;
  if (age <= 41) return 1.0;
  if (age <= 44) return 1.25;
  if (age <= 47) return 1.5;
  if (age <= 49) return 1.75;
  if (age <= 52) return 2.0;
  if (age <= 55) return 2.25;
  return 2.5;
}

function handleReadingAddEstimator(args: ToolArgs): ToolResult {
  const age = expectNumber(args, "age", { min: 1, max: 120, integer: true });
  const workingCm =
    optionalNumber(args, "working_distance_cm", { min: 20, max: 200 }) ??
    READING_ADD_REFERENCE_CM;
  const distanceSph = optionalNumber(args, "distance_sph", { min: -30, max: 30 });

  const baseAdd = ageBaseAdd(age);
  // 工作距离修正：相对 40cm 参考距离的调节需求差（1/距离，单位 D）。
  // 越近需求越大 → 需要更多下加光；越远则更少。
  const distanceAdjust =
    baseAdd > 0 ? 100 / workingCm - 100 / READING_ADD_REFERENCE_CM : 0;
  const rawAdd = Math.min(Math.max(baseAdd + distanceAdjust, 0), READING_ADD_MAX_D);
  const add = roundToReadingStep(rawAdd);

  const notes: string[] = [];

  if (age < PRESBYOPIA_ONSET_AGE) {
    notes.push(
      `${age} 岁一般还有充足的调节力，通常不需要近附加。若此年龄已明显看近吃力，多与远视、调节功能异常或用眼疲劳有关，建议先做主觉验光和调节功能检查，而非直接配老花镜。`
    );
  } else {
    notes.push(
      `近附加度数由验光师用「先给暂定下加光、再用交叉圆柱镜 / 红绿视标微调」确定，本工具只按年龄和距离给经验估算，真实值可能相差约 ±0.25~0.50D。`
    );
    notes.push(
      "配镜原则是「够用即可、留有余量」——在能看清目标距离的前提下选偏低的下加光，可保留更宽的清晰景深，不要盲目追高。左右眼近附加通常相同。"
    );
  }

  if (workingCm <= 33 && baseAdd > 0) {
    notes.push(
      `工作距离约 ${workingCm.toFixed(0)}cm，比参考的 40cm 更近，已相应加大下加光；长时间超近距离用眼更累，注意间歇休息。`
    );
  } else if (workingCm >= 60 && baseAdd > 0) {
    notes.push(
      `工作距离约 ${workingCm.toFixed(0)}cm 偏远（如台式电脑 / 乐谱），下加光相应减小；若既要看电脑又要看更近的纸面，单一下加光难以兼顾，可考虑渐进或办公（中近）镜片。`
    );
  }

  if (add >= READING_ADD_MAX_D) {
    notes.push(
      `估算下加光已达上限约 ${formatDiopter(
        READING_ADD_MAX_D
      )}；单副老花镜再加大清晰范围会更窄，若一副难以兼顾各距离，建议渐进多焦点或分距离配镜。`
    );
  }

  // 看近总度数（每眼）：看远球镜 + 近附加。
  let nearTotalLine = "";
  if (distanceSph !== undefined) {
    const nearTotal = distanceSph + add;
    nearTotalLine = `\n- 看近总度数（每眼球镜）：看远 ${formatSignedDiopter(
      distanceSph
    )} + 下加光 ${formatSignedDiopter(add)} = **${formatSignedDiopter(nearTotal)}**`;
    if (distanceSph < 0 && distanceSph + add < 0) {
      notes.push(
        "你看远是近视，加上下加光后看近仍是负度数：不少中低度近视者看近时摘掉眼镜或戴度数更浅的眼镜即可，是否需要单独的老花镜要结合裸眼近视力判断。"
      );
    }
    notes.push(
      "已有看远度数（近视 / 远视 / 散光）者，多数会选择渐进多焦点或双光镜片，把看远与看近合到一副，避免频繁换镜。"
    );
  } else {
    notes.push(
      "如需算「看近总度数」，请一并提供看远球镜度数（distance_sph）；只有老花、看远正常者，看近总度数就等于下加光本身。"
    );
  }

  const addDisplay = add > 0 ? `**约 +${trimTrailingZeros(add.toFixed(2))}D**` : "**+0.00D（暂不需要）**";

  return textResult(`## 老花（近附加 ADD）度数估算

> 随年龄增长，晶状体调节力逐渐下降，约 40 岁起看近费力、易疲劳，这就是老视（老花）。矫正靠在看远度数上叠加一份「近附加 / 下加光（ADD）」。下加光随年龄增大、约 60 岁后趋于稳定（一般不超过约 ${formatDiopter(
    READING_ADD_MAX_D
  )}），并与实际用眼距离有关。以下为科普估算，实际以主觉验光和试戴为准。

**输入**
- 年龄：${age} 岁
- 主要用眼距离：${workingCm.toFixed(0)} cm（参考距离 ${READING_ADD_REFERENCE_CM} cm）${
    distanceSph !== undefined ? `\n- 看远球镜：${formatSignedDiopter(distanceSph)}` : ""
  }

**估算结果**
- 建议近附加（下加光 ADD）：${addDisplay}${nearTotalLine}

**说明**
${renderBulletList(notes, "估算完成。")}

**提醒**
- 下加光是双眼看近的叠加度数，需与看远度数、瞳距（近用瞳距会略小）、镜片类型一起确定。
- 突然、单眼或快速加重的看近困难，或伴随头痛、视物变形，应先就医排查，而非仅配老花镜。
- 本工具只做科普参考，不替代验光师 / 医生。`);
}

/** 轴位转换：转换柱镜正负号时，轴位旋转 90°，并归一化到 (0, 180]。 */
function transposeAxis(axis: number): number {
  const rotated = axis + 90;
  return rotated > 180 ? rotated - 180 : rotated;
}

function handlePrescriptionTranspose(args: ToolArgs): ToolResult {
  const sph = expectNumber(args, "sph", { min: -30, max: 30 });
  const cyl = expectNumber(args, "cyl", { min: -10, max: 10 });
  const axis = optionalNumber(args, "axis", { min: 0, max: 180, integer: true });
  validateAxis("处方", cyl, axis);

  // 等效球镜是转换前后的不变量，可用于自检。
  const se = sph + cyl / 2;

  if (cyl === 0) {
    return textResult(`## 散光记法转换（柱镜转换）

> 「负柱镜」与「正柱镜」是同一副镜片的两种等价写法。转换只是换个记法，镜片本身不变。

**输入**
- 处方：${renderPrescriptionLine(sph, cyl)}（${describeEye(sph, cyl)}）

**结果**
- 该处方柱镜为 0（无散光），只有球镜，不存在正 / 负柱镜之分，无需转换。
- 等效球镜：${formatSignedDiopter(se)}

**提醒**
- 本工具只做记法换算与科普，不改变镜片本身，也不替代验光。`);
  }

  const currentForm = cyl < 0 ? "负柱镜（负散光）" : "正柱镜（正散光）";
  const targetForm = cyl < 0 ? "正柱镜（正散光）" : "负柱镜（负散光）";

  const newSph = sph + cyl;
  const newCyl = -cyl;
  const newAxis = transposeAxis(axis as number);

  return textResult(`## 散光记法转换（柱镜转换）

> 同一副镜片可以用「负柱镜」或「正柱镜」两种等价写法表示，两者矫正效果完全相同。验光单在验光师、医院、镜片加工软件之间流转时，常需要在两种记法间互换。转换公式：新球镜 = 原球镜 + 原柱镜，新柱镜 = −原柱镜，新轴位 = 原轴位 ± 90°（归一化到 1–180°）。

**输入（${currentForm}）**
- 处方：${renderPrescriptionLine(sph, cyl, axis)}（${describeEye(sph, cyl)}）

**转换结果（${targetForm}）**
- 处方：**${renderPrescriptionLine(newSph, newCyl, newAxis)}**

**换算过程**
- 新球镜 = ${formatSignedDiopter(sph)} + (${formatSignedDiopter(cyl)}) = ${formatSignedDiopter(newSph)}
- 新柱镜 = −(${formatSignedDiopter(cyl)}) = ${formatSignedDiopter(newCyl)}
- 新轴位 = ${axis}° ${axis! + 90 > 180 ? "−" : "+"} 90° = ${newAxis}°

**自检**
- 等效球镜（SPH + CYL/2）转换前后不变，均为 ${formatSignedDiopter(se)}，可据此核对换算是否正确。

**说明**
- 两种写法描述的是完全相同的镜片，光学效果一致，不存在「哪种度数更好」。
- 临床习惯：验光 / 眼镜行业多用负柱镜记法，部分眼科医生和早期设备用正柱镜记法。
- 轴位相差 90° 是转换的固有结果，不是错误；报读处方时务必带上轴位，避免歧义。

**提醒**
- 本工具只做记法换算与科普，不改变镜片本身，也不替代验光。`);
}

/** 按两条主子午线的矫正光度（p1=SPH、p2=SPH+CYL）判定散光屈光类型。 */
function astigmatismRefractiveType(p1: number, p2: number): string {
  if (p1 < 0 && p2 < 0) return "复性近视散光（compound myopic）";
  if (p1 > 0 && p2 > 0) return "复性远视散光（compound hyperopic）";
  if ((p1 === 0 && p2 < 0) || (p2 === 0 && p1 < 0)) return "单纯近视散光（simple myopic）";
  if ((p1 === 0 && p2 > 0) || (p2 === 0 && p1 > 0)) return "单纯远视散光（simple hyperopic）";
  return "混合散光（mixed）";
}

/** 按负柱镜轴位（±30° 窗口）判定散光轴向规则。 */
function astigmatismAxisRule(minusAxis: number): string {
  if (minusAxis <= 30 || minusAxis >= 150) return "顺规散光（with-the-rule，循规）";
  if (minusAxis >= 60 && minusAxis <= 120) return "逆规散光（against-the-rule）";
  return "斜轴散光（oblique）";
}

function handleAstigmatismTypeGuide(args: ToolArgs): ToolResult {
  const sph = expectNumber(args, "sph", { min: -30, max: 30 });
  const cyl = expectNumber(args, "cyl", { min: -10, max: 10 });
  const axis = optionalNumber(args, "axis", { min: 0, max: 180, integer: true });
  validateAxis("处方", cyl, axis);

  const se = sph + cyl / 2;

  if (cyl === 0) {
    return textResult(`## 散光类型判定

> 两条主子午线光度相同，没有柱镜分量，即不存在散光，无所谓类型与轴向规则。

**输入**
- 处方：${renderPrescriptionLine(sph, cyl)}（${describeEye(sph, cyl)}）

**结果**
- 柱镜为 0，无散光。仅为球性屈光（${sph < 0 ? "近视" : sph > 0 ? "远视" : "正视 / 平光"}），等效球镜 ${formatSignedDiopter(se)}。

**提醒**
- 本工具只做分类科普，不替代验光与诊断。`);
  }

  // 两条主子午线：沿轴位方向光度 = SPH，垂直方向光度 = SPH + CYL（与正/负柱镜记法无关）。
  const axisMeridian = axis as number;
  const perpMeridian = transposeAxis(axisMeridian);
  const pAxis = sph;
  const pPerp = sph + cyl;

  const refractiveType = astigmatismRefractiveType(pAxis, pPerp);

  // 轴向规则按「负柱镜轴位」判定：若输入是正柱镜，先转成负柱镜轴位。
  const minusAxis = cyl < 0 ? axisMeridian : transposeAxis(axisMeridian);
  const minusCyl = cyl < 0 ? cyl : -cyl;
  const minusSph = cyl < 0 ? sph : sph + cyl;
  const axisRule = astigmatismAxisRule(minusAxis);

  const notes: string[] = [];
  notes.push(
    "两条主子午线光度（SPH 与 SPH+CYL）在正、负柱镜两种记法下完全相同，所以屈光类型的判定与记法无关。"
  );
  notes.push(
    `轴向规则按「负柱镜轴位」判定（本例负柱镜轴位 ${minusAxis}°，取 ±30° 窗口：0–30° 或 150–180° 顺规、60–120° 逆规、其余斜轴）。`
  );
  if (axisRule.startsWith("顺规")) {
    notes.push("顺规散光最常见（尤其年轻人角膜垂直向更陡），多数人对低度顺规散光适应较好。");
  } else if (axisRule.startsWith("逆规")) {
    notes.push("逆规散光随年龄增长更常见，可能更明显地影响对比度与夜间视力，建议足矫并留意适应。");
  } else {
    notes.push("斜轴散光的像位于斜向，初次配戴或轴位改变时更易出现视物倾斜 / 变形，需要更充分的适应期。");
  }
  if (Math.abs(cyl) >= 2) {
    notes.push("柱镜 ≥ 2.00D 属较高散光，首次足矫可能不适，必要时分步适应，并由视光师现场试戴确认轴位。");
  }

  return textResult(`## 散光类型判定

> 散光可从两个维度描述：一是「屈光类型」——看两条主子午线的焦点相对视网膜落在哪里（由两条子午线光度的正负决定）；二是「轴向规则」——看矫正用负柱镜的轴位落在哪个方向（顺规 / 逆规 / 斜轴）。

**输入**
- 处方：${renderPrescriptionLine(sph, cyl, axisMeridian)}（${describeEye(sph, cyl)}）
- 等效球镜（SPH + CYL/2）：${formatSignedDiopter(se)}

**两条主子午线**
- 沿轴位 ${axisMeridian}° 方向：光度 ${formatSignedDiopter(pAxis)}（= SPH）
- 沿 ${perpMeridian}° 方向（垂直于轴位）：光度 ${formatSignedDiopter(pPerp)}（= SPH + CYL）

**判定结果**
- 屈光类型：**${refractiveType}**
- 轴向规则：**${axisRule}**
- 换算用负柱镜记法：${renderPrescriptionLine(minusSph, minusCyl, minusAxis)}

**说明**
${renderBulletList(notes, "判定完成。")}

**提醒**
- 分类用于科普理解，不代表「度数准不准」或「能不能适应」，也不是诊断。
- 散光短期内明显加重、双眼差异大、或矫正视力上不去（尤其不规则散光 / 疑似圆锥角膜），应到医院进一步检查。
- 本工具只做分类科普，不替代验光与诊断。`);
}

type ProgressiveDesignKey = "standard" | "short" | "premium";

type ProgressiveDesign = {
  key: ProgressiveDesignKey;
  label: string;
  min: number;
  comfortable: number;
  note: string;
};

// 各渐进设计的典型最小/舒适装配高度（mm），为行业常见经验区间。
const PROGRESSIVE_DESIGNS: ProgressiveDesign[] = [
  {
    key: "standard",
    label: "常规渐进（长通道）",
    min: 18,
    comfortable: 20,
    note: "通道长、看近与中间区域大、周边畸变最小，视觉最自然，价格通常也最友好；代价是对镜框高度要求最高。",
  },
  {
    key: "short",
    label: "短通道渐进",
    min: 14,
    comfortable: 16,
    note: "通道较短，可适配偏小 / 偏扁的镜框；代价是看近区稍小、周边像散与变形略明显，视近时低头幅度要更到位。",
  },
  {
    key: "premium",
    label: "个性化 / 自由曲面渐进",
    min: 13,
    comfortable: 15,
    note: "按个人参数优化的短通道设计，能在较低的镜框里尽量保住可用通道；价格较高，仍建议尽量给足高度。",
  },
];

type ProgressiveVerdict = "ample" | "tight" | "insufficient";

function progressiveVerdict(h: number, design: ProgressiveDesign): ProgressiveVerdict {
  if (h >= design.comfortable) return "ample";
  if (h >= design.min) return "tight";
  return "insufficient";
}

function progressiveVerdictLabel(verdict: ProgressiveVerdict): string {
  return verdict === "ample" ? "充足" : verdict === "tight" ? "临界" : "不足";
}

function progressiveDesignLine(h: number, design: ProgressiveDesign): string {
  const verdict = progressiveVerdict(h, design);
  const label = progressiveVerdictLabel(verdict);
  let detail: string;
  if (verdict === "ample") {
    detail = `高于舒适线 ${mm(h - design.comfortable)} mm`;
  } else if (verdict === "tight") {
    detail = `已达最小 ${mm(design.min)}，但距舒适线还差 ${mm(design.comfortable - h)} mm`;
  } else {
    detail = `距最小 ${mm(design.min)} 还差 ${mm(design.min - h)} mm`;
  }
  return `- ${design.label}：最小 ${mm(design.min)} / 舒适 ≥${mm(design.comfortable)} mm → **${label}**（${detail}）`;
}

function handleProgressiveFitCheck(args: ToolArgs): ToolResult {
  const fittingHeight = optionalNumber(args, "fitting_height", { min: 8, max: 40 });
  const frameB = optionalNumber(args, "frame_b", { min: 20, max: 60 });
  const design = optionalEnum(args, "design", ["standard", "short", "premium"] as const);

  if (fittingHeight === undefined && frameB === undefined) {
    throw new Error("请至少提供装配高度 fitting_height 或镜框高度 frame_b 之一");
  }

  let h: number;
  let basisLine: string;
  if (fittingHeight !== undefined) {
    h = fittingHeight;
    basisLine = `- 实测装配高度：**${mm(h)} mm**`;
    if (frameB !== undefined) {
      basisLine += `\n- 镜框高度 B：${mm(frameB)} mm（已提供装配高度，B 值仅作参考）`;
    }
  } else {
    // 粗估：瞳孔中心通常略高于镜圈几何中心，装配高度 ≈ B/2 + 2mm。
    h = (frameB as number) / 2 + 2;
    basisLine = `- 镜框高度 B：${mm(frameB as number)} mm\n- 装配高度（由 B 粗估 ≈ B/2 + 2）：**${mm(h)} mm**（估算值，实际以视光师现场标记为准）`;
  }

  const designLines = PROGRESSIVE_DESIGNS.map((d) => progressiveDesignLine(h, d)).join("\n");

  const notes: string[] = [];
  let conclusion: string;

  if (design !== undefined) {
    const target = PROGRESSIVE_DESIGNS.find((d) => d.key === design) as ProgressiveDesign;
    const verdict = progressiveVerdict(h, target);
    if (verdict === "ample") {
      conclusion = `装配高度 ${mm(h)} mm 对「${target.label}」**充足**（≥ 舒适线 ${mm(target.comfortable)} mm），可以放心装配。`;
    } else if (verdict === "tight") {
      conclusion = `装配高度 ${mm(h)} mm 对「${target.label}」**临界可装配**：达到了最小 ${mm(target.min)} mm，但未到舒适线 ${mm(target.comfortable)} mm（还差 ${mm(target.comfortable - h)} mm），看近区会偏小、通道偏紧，建议尽量把镜框配得再高一点或由视光师确认。`;
    } else {
      const needMin = target.min - h;
      const roomier = PROGRESSIVE_DESIGNS.filter((d) => progressiveVerdict(h, d) !== "insufficient");
      conclusion =
        `装配高度 ${mm(h)} mm 对「${target.label}」**不足**（低于最小 ${mm(target.min)} mm，还差 ${mm(needMin)} mm），不建议装配，否则通道被截断、看远或看近区域缺失。`;
      conclusion +=
        roomier.length > 0
          ? `\n可改选门槛更低的设计：${roomier.map((d) => d.label).join(" / ")}；或换一副更高的镜框（镜框高度 B 每增加约 2mm，装配高度约增加 1mm）。`
          : `\n当前高度连门槛最低的个性化设计都不够，建议换更高的镜框，或改用单光 / 双光方案（见下）。`;
    }
    notes.push(
      `上表给出三种设计在装配高度 ${mm(h)} mm 下的通用评估，便于与目标设计「${target.label}」对比。`
    );
    notes.push(target.note);
  } else {
    // 不指定设计时推荐：优先常规 > 短通道 > 个性化；先取舒适、再取临界。
    const comfortable = PROGRESSIVE_DESIGNS.find((d) => progressiveVerdict(h, d) === "ample");
    const feasible = PROGRESSIVE_DESIGNS.find((d) => progressiveVerdict(h, d) === "tight");
    if (comfortable !== undefined) {
      conclusion = `推荐「${comfortable.label}」：装配高度 ${mm(h)} mm 对它充足，是在该高度下视觉体验与性价比最佳的选择。`;
      notes.push(comfortable.note);
      if (comfortable.key !== "standard") {
        notes.push("常规（长通道）渐进在更高的镜框里视野更自然，若还能挑到更高的镜框可优先考虑。");
      }
    } else if (feasible !== undefined) {
      conclusion = `推荐「${feasible.label}」：装配高度 ${mm(h)} mm 仅达到它的最小值 ${mm(feasible.min)} mm（临界），可以装配但通道偏紧、看近区偏小；若能换到更高的镜框，可升级到视野更大的设计。`;
      notes.push(feasible.note);
      notes.push("临界高度下首次配戴更需要适应，建议由视光师现场试戴确认通道与看近区是否够用。");
    } else {
      conclusion = `当前装配高度 ${mm(h)} mm 低于所有渐进设计的最小门槛（个性化设计也需约 13mm），**不建议配渐进镜片**。建议换一副更高的镜框（镜框高度 B 增加约 2mm，装配高度约增加 1mm），或改用单光看远 + 单独老花镜、或双光镜片等方案。`;
      notes.push("镜框太扁 / 太小时强行装配渐进，会牺牲看近区甚至截断通道，得不偿失。");
    }
  }

  notes.push(
    "装配高度指瞳孔中心到镜片最低缘的垂直距离，须在佩戴者戴正镜架后由视光师现场标记瞳孔位置测量；B 值只是镜框几何高度，实际装配高度还受镜架在脸上的位置、鼻托与前倾角影响。"
  );
  notes.push("通道越短，看近区越小、周边像散 / 变形越明显；在高度允许时优先选更长的通道。");

  return textResult(`## 渐进镜片装配高度评估

> 渐进多焦点镜片从上到下由看远区经「渐进通道」过渡到看近区，需要足够的**装配高度**（瞳孔中心到镜片最低缘的垂直距离）来容纳这段通道。镜框太扁、装配高度不够，通道就会被截断、看近区被削掉。不同设计对最小高度要求不同：常规（长通道）最高，短通道、个性化（自由曲面）可适配更扁的镜框。

**输入**
${basisLine}
${design !== undefined ? `- 目标设计：${(PROGRESSIVE_DESIGNS.find((d) => d.key === design) as ProgressiveDesign).label}` : "- 目标设计：未指定（由工具推荐）"}

**各设计最小装配高度评估**
${designLines}

**结论**
${conclusion}

**说明**
${renderBulletList(notes, "评估完成。")}

**提醒**
- 本工具只做科普估算，最小高度为行业常见经验值，不同品牌 / 系列的实际要求可能不同，务必以镜片厂商规格与视光师现场测量为准。
- 装配高度还要配合瞳距（水平方向）一起定位，可配合 \`frame_fit_calculator\`；是否需要渐进可先用 \`progressive_lens_assessment\` 评估。`);
}

function frameFitRating(absDec: number): string {
  if (absDec < 2) return "很合适";
  if (absDec < 4) return "合适";
  if (absDec < 6) return "偏大";
  return "明显偏大";
}

function mm(value: number): string {
  return trimTrailingZeros(value.toFixed(1));
}

function handleFrameFitCalculator(args: ToolArgs): ToolResult {
  const lensWidth = expectNumber(args, "lens_width", { min: 30, max: 70 });
  const bridge = expectNumber(args, "bridge", { min: 10, max: 30 });
  const pd = expectNumber(args, "pd", { min: 40, max: 85 });
  const power = optionalNumber(args, "power", { min: -30, max: 30 });
  const templeLength = optionalNumber(args, "temple_length", { min: 100, max: 160 });

  // 盒式标注法：镜架几何中心距 = 镜圈宽度 + 鼻梁宽度。
  const framePd = lensWidth + bridge;
  // 每片光心相对镜架几何中心的移心量；正数=向鼻侧内移，负数=向颞侧外移。
  const decentration = (framePd - pd) / 2;
  const absDec = Math.abs(decentration);
  // 正面宽度粗估（不含铰链/镜腿外张），仅作参考。
  const frontWidth = 2 * lensWidth + bridge;

  const rating = frameFitRating(absDec);
  const directionWord =
    decentration > 0.05 ? "向鼻侧内移" : decentration < -0.05 ? "向颞侧外移" : "几乎无需移心";

  const notes: string[] = [];
  if (absDec < 2) {
    notes.push(
      "镜架几何中心距与你的瞳距很接近，光心基本落在瞳孔正前方，几乎不用移心，加工最理想。"
    );
  } else if (absDec < 4) {
    notes.push(
      "需要常规量级的移心，正规加工可轻松处理，对中低度数几乎没有影响。"
    );
  } else if (absDec < 6) {
    notes.push(
      "移心量偏大：高度数（约 ±4.00D 以上）会使镜片一侧明显偏厚、可能需要更大的镜片毛坯，建议优先挑选规格更贴合瞳距的镜架。"
    );
  } else {
    notes.push(
      "移心量过大：镜架规格与你的瞳距明显不匹配，除非特别中意，否则建议换一副几何中心距更接近瞳距的镜架，以免镜片偏厚、外观与光学效果打折。"
    );
  }

  if (decentration > 0.05) {
    notes.push(
      `镜架几何中心距 ${mm(framePd)}mm 大于瞳距 ${mm(pd)}mm（镜架偏宽），光心需${directionWord}每片 ${mm(absDec)}mm。`
    );
  } else if (decentration < -0.05) {
    notes.push(
      `镜架几何中心距 ${mm(framePd)}mm 小于瞳距 ${mm(pd)}mm（镜架偏窄），光心需${directionWord}每片 ${mm(absDec)}mm；外移更依赖大毛坯，度数高时尤其注意。`
    );
  } else {
    notes.push(`镜架几何中心距 ${mm(framePd)}mm 与瞳距 ${mm(pd)}mm 基本一致，光心几乎正对瞳孔。`);
  }

  let prismLine = "";
  if (power !== undefined) {
    // Prentice 公式：棱镜量(Δ) = 移心量(cm) × 光度(D)。
    const perEyePrism = (absDec / 10) * Math.abs(power);
    prismLine = `\n- 度数 ${formatSignedDiopter(power)} 时，若把光心留在镜架几何中心而不移心，每片约产生 **${trimTrailingZeros(perEyePrism.toFixed(2))}Δ** 水平棱镜（Prentice：移心 ${mm(absDec)}mm × ${trimTrailingZeros(Math.abs(power).toFixed(2))}D）。`;
    if (perEyePrism < 0.5) {
      notes.push(
        "该棱镜量很小，即使不刻意移心通常也可忽略；但正规加工仍会把光心对准瞳孔。"
      );
    } else {
      notes.push(
        `该棱镜量已不可忽略：正规加工会把光心移到瞳孔位置消除它，但移心越大所需毛坯越大、镜片边缘厚度越不对称。`
      );
    }
  }

  const templeLine = templeLength !== undefined ? `\n- 镜腿长度：${mm(templeLength)} mm` : "";

  return textResult(`## 镜架尺寸适配（光心偏移评估）

> 镜架规格常写成「镜圈宽 A□鼻梁 DBL-镜腿」（例如 52□18-140）。按盒式标注法，**镜架几何中心距 = 镜圈宽 + 鼻梁**，它与你的瞳距（PD）之差，决定了加工时每片镜片的光心要向内或向外移多少（移心量 = (几何中心距 − 瞳距) ÷ 2）。几何中心距越接近瞳距，光心越正对瞳孔，加工越理想。

**输入**
- 镜圈宽度 A：${mm(lensWidth)} mm
- 鼻梁宽度 DBL：${mm(bridge)} mm
- 双眼瞳距 PD：${mm(pd)} mm${templeLine}

**测算结果**
- 镜架几何中心距（框 PD）：**${mm(framePd)} mm**（镜圈宽 ${mm(lensWidth)} + 鼻梁 ${mm(bridge)}）
- 每片移心量：**${mm(absDec)} mm**（${directionWord}）
- 正面宽度（粗估，不含镜腿外张）：约 ${mm(frontWidth)} mm
- 贴合评估：**${rating}**${prismLine}

**说明**
${renderBulletList(notes, "数值看起来合理。")}

**提醒**
- 移心量只反映镜架规格与瞳距的匹配度，不代表镜架戴在脸上是否舒适；镜圈弧度、鼻托、镜腿宽度与脸宽也很重要。
- 高度数、渐进 / 多焦点镜片对光心（含瞳高）定位更敏感，务必以视光师现场测量为准。
- 本工具只做科普估算，不替代专业验配。`);
}

function handleMinimumBlankSize(args: ToolArgs): ToolResult {
  const frameA = expectNumber(args, "frame_a", { min: 30, max: 70 });
  const dbl = expectNumber(args, "dbl", { min: 10, max: 30 });
  const pd = expectNumber(args, "pd", { min: 40, max: 85 });
  const edInput = optionalNumber(args, "ed", { min: 20, max: 80 });
  const frameB = optionalNumber(args, "frame_b", { min: 20, max: 60 });
  const blankDiameter = optionalNumber(args, "blank_diameter", { min: 40, max: 85 });
  const cutAllowance = optionalNumber(args, "cut_allowance", { min: 0, max: 6 }) ?? 2;

  // 盒式标注法：框几何中心距 = 镜圈宽 + 鼻梁；单眼瞳距 = PD / 2。
  const framePd = frameA + dbl;
  const monoPd = pd / 2;
  // 每片移心量：把光心从框几何中心移到瞳孔所需的位移，取绝对值参与毛坯计算。
  const decentration = framePd / 2 - monoPd;
  const absDec = Math.abs(decentration);
  const decDirection =
    decentration > 0.05 ? "向鼻侧内移" : decentration < -0.05 ? "向颞侧外移" : "几乎无需移心";

  // 有效直径 ED：优先用实测值；否则用盒对角线 √(A²+B²) 保守估算（毛坯宁大勿小）；再否则用 A 粗估。
  let ed: number;
  let edSource: string;
  if (edInput !== undefined) {
    ed = edInput;
    edSource = `实测有效直径 ED ${mm(ed)}mm`;
  } else if (frameB !== undefined) {
    ed = Math.sqrt(frameA * frameA + frameB * frameB);
    edSource = `由盒对角线保守估算 ED ≈ √(A² + B²) = √(${mm(frameA)}² + ${mm(frameB)}²) ≈ ${mm(ed)}mm`;
  } else {
    ed = frameA;
    edSource = `缺少 ED 与 B，暂以镜圈宽 A ${mm(frameA)}mm 粗估（实际 ED 通常更大，务必实测）`;
  }

  // 标准公式：最小毛坯直径 = 有效直径 + 2 × 移心量 + 加工余量。
  const mbs = ed + 2 * absDec + cutAllowance;

  const notes: string[] = [];
  notes.push(
    `每片移心量 ${mm(absDec)}mm（${decDirection}）：框几何中心距 ${mm(framePd)}mm 与瞳距 ${mm(pd)}mm 之差的一半；框越宽于瞳距、移心越多，所需毛坯越大。`
  );
  notes.push(`有效直径来源：${edSource}。`);

  // 对照常见毛坯规格判断获取难度。
  let availability: string;
  if (mbs <= 65) {
    availability = "≤ 65mm，常规单光毛坯（多为 65/70mm 起）即可轻松切出，最易获得。";
  } else if (mbs <= 70) {
    availability = "在 65–70mm 之间，常见 70mm 毛坯可覆盖，一般无需特殊订货。";
  } else if (mbs <= 75) {
    availability = "在 70–75mm 之间，需要较大的 75mm 毛坯；部分高折射率 / 渐进片在该直径下可选规格变少，下单前先确认库存。";
  } else {
    availability = "超过 75mm，需 80mm 或特殊订货的大毛坯；建议改选几何中心距更贴合瞳距（A + DBL 更接近 PD）的镜架，或确认该材料是否有此直径。";
  }
  notes.push(`最小毛坯直径约 ${mm(mbs)}mm——${availability}`);

  let blankLine = "";
  if (blankDiameter !== undefined) {
    const margin = blankDiameter - mbs;
    if (margin >= 0) {
      blankLine = `\n- 手头毛坯 ${mm(blankDiameter)}mm：**够用**，余量约 ${mm(margin)}mm（直径方向，含 ${mm(cutAllowance)}mm 加工余量后仍有富余）。`;
    } else {
      blankLine = `\n- 手头毛坯 ${mm(blankDiameter)}mm：**偏小**，还差约 ${mm(-margin)}mm，直接切这副镜架可能切不全或光心移不到位；需换更大毛坯或更贴合瞳距的镜架。`;
    }
  }

  if (absDec >= 4) {
    notes.push(
      "移心量偏大会同时推高毛坯直径和镜片边缘厚度（高度数尤甚）；若毛坯规格受限，优先考虑更贴合瞳距的镜架。"
    );
  }

  return textResult(`## 最小镜片毛坯直径（MBS）

> 镜片要从一块圆形毛坯上切出，加工时还要把**光心移到瞳孔正前方**。毛坯必须大到：覆盖镜框形状（有效直径 ED）+ 两侧各让出一个移心量 + 一点加工余量。标准公式 **MBS = ED + 2 × 移心量 + 加工余量**。本工具只做科普估算，实际以加工中心的 ED 实测为准。

**输入**
- 镜圈宽度 A：${mm(frameA)} mm
- 鼻梁宽度 DBL：${mm(dbl)} mm
- 双眼瞳距 PD：${mm(pd)} mm（单眼 ${mm(monoPd)} mm）${frameB !== undefined ? `\n- 镜框高度 B：${mm(frameB)} mm` : ""}${edInput !== undefined ? `\n- 有效直径 ED：${mm(edInput)} mm` : ""}
- 加工余量：${mm(cutAllowance)} mm

**测算结果**
- 框几何中心距（框 PD）：**${mm(framePd)} mm**（A ${mm(frameA)} + DBL ${mm(dbl)}）
- 每片移心量：**${mm(absDec)} mm**（${decDirection}）
- 所用有效直径 ED：**${mm(ed)} mm**
- 最小毛坯直径 MBS：**${mm(mbs)} mm**（${mm(ed)} + 2 × ${mm(absDec)} + ${mm(cutAllowance)}）${blankLine}

**说明**
${renderBulletList(notes, "数值看起来合理。")}

**提醒**
- ED 若非实测，本工具用盒对角线 √(A²+B²) 保守估算（偏大更安全），或在只有 A 时粗估；真实 ED 取决于镜片形状，务必以加工中心测量为准。
- 本公式假设双眼对称、光心只做水平移心；如需配合瞳高（垂直移心）或大散光 / 渐进定位，所需毛坯可能更大。
- 想看移心引入的水平棱镜，可配合 \`frame_fit_calculator\`。
- 本工具只做科普估算，不替代专业验配与加工。`);
}

/** 近用垂直棱镜差分级阈值（Δ）。 */
const VERTICAL_IMBALANCE_TOLERABLE = 1.0;
const VERTICAL_IMBALANCE_BORDERLINE = 1.5;

/** 某片在垂直子午线（90°）上的光度：F_v = SPH + CYL·cos²(axis)。 */
function verticalMeridianPower(sph: number, cyl: number, axis: number): number {
  const rad = (axis * Math.PI) / 180;
  const cos = Math.cos(rad);
  return sph + cyl * cos * cos;
}

function handleVerticalImbalanceCheck(args: ToolArgs): ToolResult {
  const rightSph = expectNumber(args, "right_sph", { min: -30, max: 30 });
  const leftSph = expectNumber(args, "left_sph", { min: -30, max: 30 });
  const rightCyl = optionalNumber(args, "right_cyl", { min: -10, max: 10 }) ?? 0;
  const leftCyl = optionalNumber(args, "left_cyl", { min: -10, max: 10 }) ?? 0;
  const rightAxis = optionalNumber(args, "right_axis", { min: 0, max: 180, integer: true });
  const leftAxis = optionalNumber(args, "left_axis", { min: 0, max: 180, integer: true });
  const readingDrop = optionalNumber(args, "reading_drop", { min: 0, max: 20 }) ?? 8;

  if (rightCyl !== 0 && rightAxis === undefined) {
    throw new Error("右眼有柱镜（right_cyl≠0）时必须提供 right_axis");
  }
  if (leftCyl !== 0 && leftAxis === undefined) {
    throw new Error("左眼有柱镜（left_cyl≠0）时必须提供 left_axis");
  }

  // 垂直子午线光度。无柱镜时轴位不参与（cos² 项乘 0）。
  const fvRight = verticalMeridianPower(rightSph, rightCyl, rightAxis ?? 0);
  const fvLeft = verticalMeridianPower(leftSph, leftCyl, leftAxis ?? 0);

  const dropCm = readingDrop / 10;
  // 向下注视：正镜呈 base-up，负镜呈 base-down；以 base-up 为正号。
  const prismRight = fvRight * dropCm;
  const prismLeft = fvLeft * dropCm;
  // 差异棱镜 = 两眼垂直光度差 × 向下量（标准配镜公式）。
  const imbalance = Math.abs(fvRight - fvLeft) * dropCm;

  const baseWord = (fv: number): string =>
    fv > 0.05 ? "base-up（基底朝上）" : fv < -0.05 ? "base-down（基底朝下）" : "几乎无垂直棱镜";

  let level: string;
  let advice: string;
  if (imbalance < VERTICAL_IMBALANCE_TOLERABLE) {
    level = "可忽略 / 多可耐受";
    advice =
      "差异棱镜较小，多数人靠垂直融像储备即可克服，通常无需特殊处理；按常规配镜即可，若近距离仍有不适再复查。";
  } else if (imbalance < VERTICAL_IMBALANCE_BORDERLINE) {
    level = "临界（部分人有症状）";
    advice =
      "处于临界范围，长时间近距离用眼（阅读 / 手机 / 电脑）可能出现眼疲劳或偶发复视；可优先考虑单独配一副近用 / 工作镜（把两眼近用光心分别对准向下注视点），或改用隐形眼镜。";
  } else {
    level = "显著（常需处理）";
    advice =
      "差异棱镜明显，近距离阅读易出现复视、串行、眼酸胀，建议采取补偿方案：① 单独配近用镜并下移光心；② 隐形眼镜（镜片随眼转动、光心始终对准瞳孔，几乎不产生差异棱镜）；③ 双光片用削底(slab-off)工艺或 Fresnel 压贴棱镜补偿；④ 请视光师做双眼视功能评估后定方案。";
  }

  const notes: string[] = [];
  notes.push(
    `垂直子午线光度：右眼 F_v=${formatSignedDiopter(fvRight)}、左眼 F_v=${formatSignedDiopter(fvLeft)}（F_v = SPH + CYL·cos²轴位；无散光时即 SPH）。`
  );
  notes.push(
    `向下 ${mm(readingDrop)}mm 注视时每片垂直棱镜：右眼约 ${trimTrailingZeros(Math.abs(prismRight).toFixed(2))}Δ ${baseWord(fvRight)}、左眼约 ${trimTrailingZeros(Math.abs(prismLeft).toFixed(2))}Δ ${baseWord(fvLeft)}。`
  );
  if (imbalance >= VERTICAL_IMBALANCE_TOLERABLE) {
    const higherEye = fvRight > fvLeft ? "右眼" : "左眼";
    notes.push(
      `两眼垂直棱镜方向 / 大小不一致，${higherEye}偏正（base-up 更强），向下看时两眼影像被上下拉开，需靠垂直融像维持单像。`
    );
  }
  if (Math.abs(rightSph - leftSph) < 0.25 && Math.abs(rightCyl - leftCyl) < 0.25) {
    notes.push("两眼度数接近，垂直方向差异很小，通常不构成问题。");
  }

  return textResult(`## 近用垂直棱镜差（上下不平衡）评估

> 向下阅读时，视线落在镜片光心下方，每片按 **Prentice 公式**（棱镜 Δ = 向下量cm × 垂直光度D）产生垂直棱镜。屈光参差者两眼垂直光度不同，两侧棱镜不相等，形成需要垂直融像克服的「差异棱镜」——过大会在看书 / 看手机时引起眼疲劳、复视。水平方向因融像储备大，一般不单独评估。以下为科普估算，实际以验光与双眼视功能检查为准。

**双眼度数**
- 右眼 OD：${renderPrescriptionLine(rightSph, rightCyl, rightCyl !== 0 ? rightAxis : undefined)}
- 左眼 OS：${renderPrescriptionLine(leftSph, leftCyl, leftCyl !== 0 ? leftAxis : undefined)}
- 向下注视量：${mm(readingDrop)} mm（光心下方）

**测算结果**
- 两眼垂直光度差：${formatDiopter(Math.abs(fvRight - fvLeft))}
- **差异垂直棱镜：约 ${trimTrailingZeros(imbalance.toFixed(2))}Δ** → **${level}**
- 判读阈值：< ${trimTrailingZeros(VERTICAL_IMBALANCE_TOLERABLE.toFixed(1))}Δ 多可耐受、${trimTrailingZeros(VERTICAL_IMBALANCE_TOLERABLE.toFixed(1))}–${trimTrailingZeros(VERTICAL_IMBALANCE_BORDERLINE.toFixed(1))}Δ 临界、≥ ${trimTrailingZeros(VERTICAL_IMBALANCE_BORDERLINE.toFixed(1))}Δ 显著

**建议**
- ${advice}

**说明**
${renderBulletList(notes, "数值看起来合理。")}

**提醒**
- 本评估只针对**垂直**方向的差异棱镜（上下不平衡），这是屈光参差近用时最常见的症状来源；水平方向通常可被较大的融像储备代偿。
- 向下注视量默认 8mm（常见 8–10mm），实际取决于镜架高度、瞳高与习惯坐姿，差异棱镜随该值线性增减。
- 渐进 / 双光片在向下注视区同样会产生差异棱镜，需视光师结合子段高度 / 加工工艺评估。
- 想把处方棱镜合成 / 分解，可配合 \`prism_resolver\`；想看整体屈光参差与影像不等，可配合 \`anisometropia_guide\`。
- 本工具只做科普估算，不替代专业验光与处方。`);
}

const TILT_CYL_NEGLIGIBLE = 0.12;
const TILT_CYL_NOTICEABLE = 0.25;

function handleLensTiltCompensation(args: ToolArgs): ToolResult {
  const power = expectNumber(args, "power", { min: -20, max: 20 });
  const tiltAngle = expectNumber(args, "tilt_angle", { min: 0, max: 40 });
  const tiltType = optionalEnum(args, "tilt_type", ["pantoscopic", "faceform"] as const) ?? "pantoscopic";
  const index = optionalNumber(args, "index", { min: 1.4, max: 1.9 }) ?? 1.5;

  const rad = (tiltAngle * Math.PI) / 180;
  const sin = Math.sin(rad);
  const tan = Math.tan(rad);
  // Martin 斜向屈光：倾斜后等效球镜 S' = F·(1 + sin²θ/(2n))，引入散光 C' = S'·tan²θ。
  const effectiveSphere = power * (1 + (sin * sin) / (2 * index));
  const inducedCyl = effectiveSphere * tan * tan;
  const sphereShift = effectiveSphere - power;
  // 前倾角绕水平轴（引入轴 180°）；面弯绕垂直轴（引入轴 90°）。
  const inducedAxis = tiltType === "pantoscopic" ? 180 : 90;
  const absCyl = Math.abs(inducedCyl);

  const typeLabel =
    tiltType === "pantoscopic" ? "前倾角（pantoscopic，绕水平轴）" : "面弯 / 包裹角（faceform / wrap，绕垂直轴）";

  let level: string;
  let advice: string;
  if (tiltAngle === 0 || absCyl < TILT_CYL_NEGLIGIBLE) {
    level = "可忽略";
    advice =
      "倾斜引入的散光小于约 0.12D（不足一个 0.25D 步进），对视觉基本无影响，按常规配镜即可，无需特别补偿。";
  } else if (absCyl < TILT_CYL_NOTICEABLE) {
    level = "临界（约一个处方步进）";
    advice =
      "倾斜引入的散光接近 0.25D，对多数人影响有限；若对清晰度敏感、或镜片度数 / 面弯还会更大，可请视光师考虑做如戴位置（position-of-wear）补偿，或适当减小倾斜。";
  } else {
    level = "明显（建议补偿）";
    advice =
      "倾斜引入的散光达到或超过 0.25D，可能带来视物变形、边缘模糊或视疲劳，建议：① 选用会做「如戴位置补偿」的高端 / 自由曲面（freeform）镜片，按实际前倾角 / 面弯 / 镜眼距反算镜片面；② 面弯过大的运动 / 包裹型镜架适当减小包裹角；③ 高度数者尤其注意，偏差随度数线性放大。";
  }

  const notes: string[] = [];
  notes.push(
    `倾斜后等效球镜 S' = F·(1 + sin²θ/(2n)) = ${formatSignedDiopter(power)}·(1 + sin²${trimTrailingZeros(tiltAngle.toFixed(0))}°/(2×${trimTrailingZeros(index.toFixed(2))})) ≈ ${formatSignedDiopter(effectiveSphere)}。`
  );
  notes.push(
    `引入散光 C' = S'·tan²θ ≈ ${formatSignedDiopter(inducedCyl)}，轴位 ${inducedAxis}°（与旋转轴平行）。`
  );
  if (tiltType === "pantoscopic") {
    notes.push(
      "适度前倾角（约 8–12°）是镜架的正常设计，镜片通常按此下移光心并留有余量；真正需要留意的是前倾角过大，或运动 / 包裹型镜架的面弯。"
    );
  } else {
    notes.push(
      "面弯 / 包裹角常见于运动镜、太阳镜等包裹型镜架，是倾斜补偿里更常见的问题来源——包裹角越大、度数越高，引入的散光越明显。"
    );
  }
  if (Math.abs(power) >= 4) {
    notes.push("镜片度数较高，倾斜引入的偏差被放大，更建议选用带如戴补偿的镜片。");
  }

  return textResult(`## 镜片倾斜（${typeLabel.split("（")[0]}）引起的度数变化与补偿

> 镜片相对视线倾斜时，到达眼睛的「如戴」光度会变化：球镜略增强，并引入一个轴位与旋转轴平行的散光（斜向屈光 / Martin 公式）。以下为科普估算，散光处方需按主子午线分别评估，实际以视光师与加工为准。

**输入**
- 镜片球镜光度 F：${formatSignedDiopter(power)}
- 倾斜角 θ：${trimTrailingZeros(tiltAngle.toFixed(1))}°
- 倾斜类型：${typeLabel}
- 折射率 n：${trimTrailingZeros(index.toFixed(2))}

**测算结果**
- 倾斜后等效球镜 S'：**${formatSignedDiopter(effectiveSphere)}**（较原球镜 ${sphereShift === 0 ? "无变化" : `绝对值增大约 ${formatDiopter(Math.abs(sphereShift))}`}）
- **引入散光 C'：约 ${formatSignedDiopter(inducedCyl)} × ${inducedAxis}°** → **${level}**
- 如戴等效度数：约 ${formatSignedDiopter(effectiveSphere)} / ${formatSignedDiopter(inducedCyl)} × ${inducedAxis}°
- 判读阈值（按引入散光大小）：< ${trimTrailingZeros(TILT_CYL_NEGLIGIBLE.toFixed(2))}D 可忽略、${trimTrailingZeros(TILT_CYL_NEGLIGIBLE.toFixed(2))}–${trimTrailingZeros(TILT_CYL_NOTICEABLE.toFixed(2))}D 临界、≥ ${trimTrailingZeros(TILT_CYL_NOTICEABLE.toFixed(2))}D 明显

**建议**
- ${advice}

**说明**
${renderBulletList(notes, "数值看起来合理。")}

**提醒**
- 本工具按「球镜光度」估算；散光处方应分别代入两条主子午线光度评估，叠加后的实际如戴度数更复杂，请以验光师为准。
- 「如戴位置补偿」还需结合镜眼距（顶点距离）、前倾角、面弯一起反算，本工具只给其中倾斜一项的量级。
- 想评估镜架与瞳距的水平贴合 / 光心移位，可配合 \`frame_fit_calculator\`；想把框架镜换算成隐形眼镜度数（顶点补偿），可配合 \`contact_lens_power\`。
- 本工具只做科普估算，不替代专业验光与处方。`);
}

// 单片放大率量级分级门槛（放大 / 缩小百分比的绝对值，单位 %）。
const SM_PERCENT_SMALL = 5;
const SM_PERCENT_NOTICEABLE = 8;

function handleSpectacleMagnification(args: ToolArgs): ToolResult {
  const power = expectNumber(args, "power", { min: -20, max: 20 });
  const vertexMm = optionalNumber(args, "vertex_distance", { min: 0, max: 20 }) ?? 12;
  const baseCurve = optionalNumber(args, "base_curve", { min: 0, max: 20 });
  const centerThicknessMm = optionalNumber(args, "center_thickness", { min: 0, max: 15 });
  const index = optionalNumber(args, "index", { min: 1.4, max: 1.9 }) ?? 1.5;

  const d = vertexMm / 1000; // m
  // 镜度因子 PF = 1 / (1 − d·Fv)。
  const powerFactor = 1 / (1 - d * power);
  if (!Number.isFinite(powerFactor) || powerFactor <= 0) {
    throw new Error("镜度与镜眼距组合超出可估算范围，请检查输入");
  }

  // 外形因子 SF = 1 / (1 − (t/n)·F1)，需同时提供基弧面度数与中心厚度。
  let shapeFactor: number | undefined;
  const hasShape = baseCurve !== undefined && centerThicknessMm !== undefined;
  if (hasShape) {
    const t = (centerThicknessMm as number) / 1000; // m
    shapeFactor = 1 / (1 - (t / index) * (baseCurve as number));
    if (!Number.isFinite(shapeFactor) || shapeFactor <= 0) {
      throw new Error("基弧面度数与中心厚度组合超出可估算范围，请检查输入");
    }
  }

  const sm = shapeFactor === undefined ? powerFactor : powerFactor * shapeFactor;
  const percent = (sm - 1) * 100;
  const absPercent = Math.abs(percent);
  const direction = percent > 0.05 ? "放大" : percent < -0.05 ? "缩小" : "基本无变化";

  let level: string;
  let advice: string;
  if (absPercent < SM_PERCENT_SMALL) {
    level = "较小";
    advice =
      "单片放大 / 缩小量较小（绝对值 < 约 5%），通常不易察觉；若两眼度数相近，不等像一般不成问题。";
  } else if (absPercent < SM_PERCENT_NOTICEABLE) {
    level = "可察觉";
    advice =
      "单片放大 / 缩小量约 5%–8%，部分人能感到像的大小变化或外观差异；若双眼这一数值相差较大（屈光参差），可能引起不等像不适，建议用 anisometropia_guide 评估两眼之差。";
  } else {
    level = "明显";
    advice =
      "单片放大 / 缩小量 ≥ 约 8%，外观与成像变化较明显：正镜（远视）戴镜显眼大、负镜（近视）显眼小；若两眼度数差大，不等像耐受往往成为难点。可考虑隐形眼镜（镜眼距≈0，放大率更接近 1）、或请视光师在基弧 / 厚度上做等像（iseikonic）设计。";
  }

  const smNotes: string[] = [];
  smNotes.push(
    `镜度因子 PF = 1 / (1 − d·Fv) = 1 / (1 − ${trimTrailingZeros((d).toFixed(3))}×${formatSignedDiopter(power)}) ≈ ${trimTrailingZeros(powerFactor.toFixed(4))}（${((powerFactor - 1) * 100 >= 0 ? "+" : "")}${trimTrailingZeros(((powerFactor - 1) * 100).toFixed(2))}%）。`
  );
  if (hasShape) {
    smNotes.push(
      `外形因子 SF = 1 / (1 − (t/n)·F1) = 1 / (1 − (${trimTrailingZeros(((centerThicknessMm as number) / 1000).toFixed(4))}/${trimTrailingZeros(index.toFixed(2))})×${formatSignedDiopter(baseCurve as number)}) ≈ ${trimTrailingZeros((shapeFactor as number).toFixed(4))}（${(((shapeFactor as number) - 1) * 100 >= 0 ? "+" : "")}${trimTrailingZeros((((shapeFactor as number) - 1) * 100).toFixed(2))}%）。`
    );
    smNotes.push("外形因子来自镜片前表面曲率与中心厚度：基弧越弯、中心越厚，放大越多（对正镜尤其明显）。");
  } else {
    smNotes.push(
      "未同时提供基弧面度数（base_curve）与中心厚度（center_thickness），本次仅计镜度因子；补齐两者可一并估算外形因子，得到更完整的总放大率。"
    );
  }
  smNotes.push(
    "镜眼距越大，正镜放大 / 负镜缩小越明显——这也是隐形眼镜（镜眼距≈0）放大率更接近 1、成像更接近真实大小的原因。"
  );

  const shapeInputLine = hasShape
    ? `- 前表面度数 F1：${formatSignedDiopter(baseCurve as number)}，中心厚度 t：${trimTrailingZeros((centerThicknessMm as number).toFixed(2))}mm`
    : "- 前表面度数 / 中心厚度：未提供（仅计镜度因子）";

  return textResult(`## 眼镜放大率（视网膜像放大 / 缩小）估算

> 框架镜会把视网膜上的像放大或缩小：正镜（远视）放大、负镜（近视）缩小。总放大率 SM = 镜度因子 PF × 外形因子 SF。以下为科普估算，散光请按主子午线分别评估，实际以视光师为准。

**输入**
- 后顶点球镜度数 Fv：${formatSignedDiopter(power)}
- 镜眼距 d：${trimTrailingZeros(vertexMm.toFixed(1))}mm
${shapeInputLine}
- 折射率 n：${trimTrailingZeros(index.toFixed(2))}

**测算结果**
- 镜度因子 PF：**${trimTrailingZeros(powerFactor.toFixed(4))}**${hasShape ? `\n- 外形因子 SF：**${trimTrailingZeros((shapeFactor as number).toFixed(4))}**` : ""}
- **总放大率 SM${hasShape ? "（PF×SF）" : "（仅 PF）"}：${trimTrailingZeros(sm.toFixed(4))}** → 像${direction} **${trimTrailingZeros(absPercent.toFixed(2))}%** → **${level}**
- 判读阈值（按单片放大 / 缩小百分比绝对值）：< ${SM_PERCENT_SMALL}% 较小、${SM_PERCENT_SMALL}%–${SM_PERCENT_NOTICEABLE}% 可察觉、≥ ${SM_PERCENT_NOTICEABLE}% 明显

**建议**
- ${advice}

**说明**
${renderBulletList(smNotes, "数值看起来合理。")}

**提醒**
- 本工具按「球镜后顶点度数」估算；散光处方应分别代入两条主子午线光度评估，两条主子午线放大率不同即为子午线性不等像。
- 不等像（aniseikonia）是两眼放大率之差造成的，经验上框架镜每 1.00D 屈光参差约对应 1.5% 像差；要评估两眼之差与耐受，请配合 \`anisometropia_guide\`。
- 想把框架镜换算成镜眼距≈0 的隐形眼镜度数（顶点补偿），可配合 \`contact_lens_power\`。
- 本工具只做科普估算，不替代专业验光与处方。`);
}

const DIGITAL_SYMPTOMS = [
  "dryness",
  "blur",
  "headache",
  "double_vision",
  "neck_shoulder",
  "tearing",
  "light_sensitive",
] as const;
type DigitalSymptom = (typeof DIGITAL_SYMPTOMS)[number];

const DIGITAL_SYMPTOM_LABELS: Record<DigitalSymptom, string> = {
  dryness: "眼干涩 / 异物感",
  blur: "视物模糊 / 聚焦变慢",
  headache: "头痛 / 眉骨胀",
  double_vision: "重影 / 复视",
  neck_shoulder: "颈肩酸痛",
  tearing: "流泪",
  light_sensitive: "畏光",
};

function parseDigitalSymptoms(args: ToolArgs): DigitalSymptom[] {
  const raw = args["symptoms"];
  if (raw === undefined || raw === null) {
    return [];
  }
  if (!Array.isArray(raw)) {
    throw new Error("参数 symptoms 必须是字符串数组");
  }
  const result: DigitalSymptom[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || !(DIGITAL_SYMPTOMS as readonly string[]).includes(item)) {
      throw new Error(`参数 symptoms 的取值必须是以下之一：${DIGITAL_SYMPTOMS.join(", ")}`);
    }
    if (!result.includes(item as DigitalSymptom)) {
      result.push(item as DigitalSymptom);
    }
  }
  return result;
}

function handleDigitalEyestrainGuide(args: ToolArgs): ToolResult {
  const hours = expectNumber(args, "screen_hours", { min: 0, max: 24 });
  const symptoms = parseDigitalSymptoms(args);
  const takesBreaks = optionalBoolean(args, "takes_breaks") ?? false;
  const distanceCm = optionalNumber(args, "screen_distance_cm", { min: 15, max: 120 });
  const age = optionalNumber(args, "age", { min: 5, max: 120 });

  const has = (s: DigitalSymptom) => symptoms.includes(s);
  const midHours = hours >= 4;
  const highHours = hours >= 6;

  // 风险打分：时长分 + 症状数 + 未规律休息惩罚。
  const hoursScore = hours < 2 ? 0 : hours < 4 ? 1 : hours < 7 ? 2 : hours < 10 ? 3 : 4;
  const breakPenalty = !takesBreaks && hours >= 2 ? 1 : 0;
  const totalScore = hoursScore + symptoms.length + breakPenalty;

  let level: string;
  let levelSummary: string;
  if (totalScore <= 1) {
    level = "低";
    levelSummary = "数字视疲劳风险较低，保持良好用眼习惯即可。";
  } else if (totalScore <= 4) {
    level = "中";
    levelSummary = "存在一定数字视疲劳风险，建议落实下面的护眼措施并观察。";
  } else {
    level = "高";
    levelSummary = "数字视疲劳风险较高，建议尽快调整用眼习惯，症状持续时及时就医。";
  }

  // 屏幕距离评估。
  let distanceLine: string;
  if (distanceCm === undefined) {
    distanceLine = "- 眼睛到屏幕距离：未填写（推荐约 50–70cm，约一臂距离）";
  } else {
    let label: string;
    if (distanceCm < 50) {
      label = "偏近";
    } else if (distanceCm > 70) {
      label = "偏远";
    } else {
      label = "合适";
    }
    distanceLine = `- 眼睛到屏幕距离：${String(Math.round(distanceCm))}cm（评估：${label}，推荐 50–70cm）`;
  }

  // 分级建议。
  const recs: Array<{ tag: string; text: string }> = [];

  recs.push({
    tag: midHours || !takesBreaks ? "优先" : "建议",
    text:
      "遵循 20-20-20 休息法：每近距离用眼约 20 分钟，抬头远眺 6 米（约 20 英尺）外至少 20 秒；每用眼 1 小时起身活动一下。" +
      (takesBreaks ? "你已表示有规律休息，继续保持。" : "目前未规律休息，这是最容易见效的一步。"),
  });

  if (has("dryness") || has("tearing") || has("light_sensitive") || highHours) {
    recs.push({
      tag: has("dryness") ? "优先" : "建议",
      text:
        "有意识地完整眨眼：盯屏幕时眨眼次数会明显下降，导致眼表干涩、异物感甚至反射性流泪；可配合不含防腐剂的人工泪液，避免空调 / 风扇直吹，保持环境湿度。",
    });
  }

  recs.push({
    tag: distanceCm !== undefined && distanceCm < 50 ? "优先" : "建议",
    text:
      "屏幕摆位：眼睛到屏幕约 50–70cm（约一臂），屏幕上沿与视线齐平或略低，视线自然下视约 15–20°，可缩小睑裂暴露面积、减轻干眼与调节负担。",
  });

  if (has("light_sensitive") || midHours) {
    recs.push({
      tag: "建议",
      text:
        "改善照明与反光：让屏幕亮度与环境亮度接近，避免屏幕正对窗户或强光源产生反光，房间不要全黑；镜片加减反射（AR）膜有助减少眩光（可用 lens_coating_advisor 评估是否值得）。",
    });
  }

  if (has("blur") || has("headache") || has("double_vision") || (age !== undefined && age >= 40)) {
    if (age !== undefined && age >= 40) {
      recs.push({
        tag: "建议",
        text:
          "矫正与镜片：你的年龄已进入老视（老花）阶段，长时间近距离用眼吃力可能与调节力下降有关——可评估近附加（reading_add_estimator）或办公 / 渐进镜片（progressive_lens_assessment），别用看远度数硬撑近距离工作。",
      });
    } else {
      recs.push({
        tag: "建议",
        text:
          "矫正到位：持续模糊 / 头痛也可能来自未矫正或过矫的近视、远视、散光，或双眼协调（集合 / 调节）问题；若戴镜仍不适，建议复查验光与双眼视功能。",
      });
    }
  }

  // 就医提示。
  const seeDoctor =
    has("double_vision") || (has("headache") && has("blur")) || symptoms.length >= 4;
  const doctorLine = seeDoctor
    ? "⚠️ 建议就医：出现重影 / 复视、持续头痛、明显视力下降、眼痛或长期干眼等，单靠护眼习惯往往难以缓解，请到眼科或专业视光门诊检查，排查未矫正屈光不正、双眼视功能异常、干眼症等。"
    : "目前症状以疲劳为主，可先按上面的护眼建议调整 1–2 周；若出现重影、持续头痛、明显视力下降或眼痛，或调整后仍不缓解，请及时就医。";

  const symptomLine =
    symptoms.length === 0
      ? "- 当前症状：未填写"
      : `- 当前症状：${symptoms.map((s) => DIGITAL_SYMPTOM_LABELS[s]).join("、")}`;
  const ageLine =
    age === undefined ? "- 年龄：未填写" : `- 年龄：${String(Math.round(age))} 岁`;

  const recLines = recs.map((r) => `- 【${r.tag}】${r.text}`).join("\n");

  return textResult(`## 数字视疲劳（电脑视觉综合征）评估与护眼建议

> 长时间看屏幕引起的眼干、酸胀、模糊、头痛等统称「数字视疲劳 / 电脑视觉综合征（CVS）」。以下按你的用眼情况做科普评估与分级建议（【优先】最值得先做），不替代专业眼科 / 视光检查。

**输入**
- 日均屏幕时长：${trimTrailingZeros(hours.toFixed(1))} 小时
${symptomLine}
- 是否规律休息：${takesBreaks ? "是" : "否"}
${distanceLine}
${ageLine}

**风险评估**
- 风险评分：**${totalScore}**（时长 ${hoursScore} + 症状 ${symptoms.length} + 未规律休息 ${breakPenalty}）
- 风险等级：**${level}**
- ${levelSummary}

**护眼建议（按优先级）**
${recLines}

**就医提示**
- ${doctorLine}

**说明**
- 评分仅为粗略自助分级：时长越长、症状越多、没有规律休息，风险越高；它衡量的是「用眼负荷与不适」，不是某种眼病的诊断。
- 数字视疲劳多为功能性、可逆，调整用眼习惯后常能缓解；但重影、持续头痛、视力明显下降需排查器质性或双眼视问题。
- 本工具侧重用眼习惯，镜片镀膜（防蓝光 / 减反射等）是否值得购买请配合 \`lens_coating_advisor\`；是否需要近附加 / 渐进请配合 \`reading_add_estimator\`、\`progressive_lens_assessment\`。
- 本工具只做科普评估，不替代专业眼科与视光检查。`);
}

// 配镜处方公差（ANSI Z80.1 / ISO 21987 常用阈值）。
const RX_SPHERE_TOL_LOW = 0.13; // 参考度数（绝对值较大的主子午线）≤ 6.50D 时的球镜/子午线公差
const RX_SPHERE_HIGH_THRESHOLD = 6.5; // 超过此值改按百分比
const RX_SPHERE_HIGH_PCT = 0.02; // 高度数球镜/子午线公差 = 2%
const RX_CYL_TOL_LOW = 0.13; // 柱镜 ≤ 2.00D
const RX_CYL_TOL_MID = 0.15; // 柱镜 2.00–4.50D
const RX_CYL_HIGH_PCT = 0.04; // 柱镜 > 4.50D 按 4%
const RX_ADD_TOL_LOW = 0.12; // 下加光 ≤ 4.00D
const RX_ADD_TOL_HIGH = 0.18; // 下加光 > 4.00D
const RX_TOL_EPS = 1e-9;

function rxSphereTolerance(higherMeridianAbs: number): number {
  return higherMeridianAbs <= RX_SPHERE_HIGH_THRESHOLD
    ? RX_SPHERE_TOL_LOW
    : RX_SPHERE_HIGH_PCT * higherMeridianAbs;
}

function rxCylinderTolerance(cylMag: number): number {
  if (cylMag <= 2.0) return RX_CYL_TOL_LOW;
  if (cylMag <= 4.5) return RX_CYL_TOL_MID;
  return RX_CYL_HIGH_PCT * cylMag;
}

// 柱镜轴位公差：随柱镜增大而收紧（ANSI Z80.1 阶梯）。
function rxAxisTolerance(cylMag: number): number {
  if (cylMag <= 0.25) return 14;
  if (cylMag <= 0.5) return 7;
  if (cylMag <= 0.75) return 5;
  if (cylMag <= 1.5) return 3;
  return 2;
}

function axisCircularDiff(a: number, b: number): number {
  let d = Math.abs(a - b);
  if (d > 90) d = 180 - d;
  return d;
}

function formatTolDiopter(value: number): string {
  return `±${trimTrailingZeros(value.toFixed(2))}D`;
}

function handleRxToleranceCheck(args: ToolArgs): ToolResult {
  const orderedSph = expectNumber(args, "ordered_sph", { min: -30, max: 30 });
  const orderedCyl = optionalNumber(args, "ordered_cyl", { min: -10, max: 10 }) ?? 0;
  const orderedAxis = optionalNumber(args, "ordered_axis", { min: 0, max: 180, integer: true });
  validateAxis("订单处方", orderedCyl, orderedAxis);

  const measuredSph = expectNumber(args, "measured_sph", { min: -30, max: 30 });
  const measuredCylRaw = optionalNumber(args, "measured_cyl", { min: -10, max: 10 }) ?? 0;
  const measuredAxisRaw = optionalNumber(args, "measured_axis", { min: 0, max: 180, integer: true });
  validateAxis("实测处方", measuredCylRaw, measuredAxisRaw);

  const orderedAdd = optionalNumber(args, "ordered_add", { min: 0, max: 6 });
  const measuredAdd = optionalNumber(args, "measured_add", { min: 0, max: 6 });
  if ((orderedAdd === undefined) !== (measuredAdd === undefined)) {
    throw new Error("核验下加光 ADD 时需同时提供 ordered_add 与 measured_add");
  }

  // 统一柱镜记法：以订单柱镜的符号为准（订单无柱镜时按负柱镜记法），必要时转置实测处方再比对。
  const targetNegative = orderedCyl <= 0;
  let mSph = measuredSph;
  let mCyl = measuredCylRaw;
  let mAxis = measuredAxisRaw;
  let transposed = false;
  if (mCyl !== 0 && mCyl < 0 !== targetNegative) {
    mSph = measuredSph + measuredCylRaw;
    mCyl = -measuredCylRaw;
    mAxis = measuredAxisRaw === undefined ? undefined : transposeAxis(measuredAxisRaw);
    transposed = true;
  }

  // 订单两条主子午线：沿轴位方向 = SPH，垂直方向 = SPH + CYL。参考度数取绝对值较大者。
  const m1 = orderedSph;
  const m2 = orderedSph + orderedCyl;
  const higherMeridian = Math.abs(m1) >= Math.abs(m2) ? m1 : m2;
  const sphereTol = rxSphereTolerance(Math.abs(higherMeridian));
  const cylMag = Math.abs(orderedCyl);
  const cylTol = rxCylinderTolerance(cylMag);
  const axisTol = rxAxisTolerance(cylMag);

  const sphereDelta = mSph - orderedSph;
  const cylDelta = mCyl - orderedCyl;

  const failed: string[] = [];
  const lines: string[] = [];

  const spherePass = Math.abs(sphereDelta) <= sphereTol + RX_TOL_EPS;
  if (!spherePass) failed.push("球镜 SPH");
  lines.push(
    `球镜 SPH：订单 ${formatSignedDiopter(orderedSph)}，实测 ${formatSignedDiopter(mSph)}，偏差 ${formatDiopter(
      Math.abs(sphereDelta)
    )}，公差 ${formatTolDiopter(sphereTol)} → ${spherePass ? "✅ 合格" : "❌ 超差"}`
  );

  const cylPass = Math.abs(cylDelta) <= cylTol + RX_TOL_EPS;
  if (!cylPass) failed.push("柱镜 CYL");
  lines.push(
    `柱镜 CYL：订单 ${formatSignedDiopter(orderedCyl)}，实测 ${formatSignedDiopter(mCyl)}，偏差 ${formatDiopter(
      Math.abs(cylDelta)
    )}，公差 ${formatTolDiopter(cylTol)} → ${cylPass ? "✅ 合格" : "❌ 超差"}`
  );

  // 轴位仅在订单与实测都带柱镜时可比对。
  if (orderedCyl !== 0 && mCyl !== 0) {
    const axisDelta = axisCircularDiff(mAxis as number, orderedAxis as number);
    const axisPass = axisDelta <= axisTol + RX_TOL_EPS;
    if (!axisPass) failed.push("轴位 AXIS");
    lines.push(
      `轴位 AXIS：订单 ${orderedAxis}°，实测 ${mAxis}°，偏差 ${axisDelta}°，公差 ±${axisTol}° → ${
        axisPass ? "✅ 合格" : "❌ 超差"
      }`
    );
  } else if (orderedCyl !== 0 && mCyl === 0) {
    failed.push("柱镜 CYL");
    lines.push("轴位 AXIS：实测无柱镜，轴位无从比对（柱镜项已判超差）。");
  } else if (orderedCyl === 0 && mCyl !== 0) {
    lines.push("轴位 AXIS：订单无柱镜，无基准轴位可比；实测多出的柱镜已并入柱镜项核验。");
  } else {
    lines.push("轴位 AXIS：订单与实测均无柱镜，无需核验。");
  }

  if (orderedAdd !== undefined && measuredAdd !== undefined) {
    const addTol = orderedAdd <= 4.0 ? RX_ADD_TOL_LOW : RX_ADD_TOL_HIGH;
    const addDelta = measuredAdd - orderedAdd;
    const addPass = Math.abs(addDelta) <= addTol + RX_TOL_EPS;
    if (!addPass) failed.push("下加光 ADD");
    lines.push(
      `下加光 ADD：订单 ${formatSignedDiopter(orderedAdd)}，实测 ${formatSignedDiopter(
        measuredAdd
      )}，偏差 ${formatDiopter(Math.abs(addDelta))}，公差 ${formatTolDiopter(addTol)} → ${
        addPass ? "✅ 合格" : "❌ 超差"
      }`
    );
  }

  const verdict = failed.length === 0 ? "合格" : "超差";
  const conclusion =
    failed.length === 0
      ? "**合格**：各项均在 ANSI Z80.1 / ISO 21987 允许公差之内，可按此验收。"
      : `**超差**：以下项目超出允许公差——${failed.join("、")}。建议联系加工方复核或重做，并确认装配（移心、轴位）是否正确。`;

  const measuredLine = transposed
    ? `${renderPrescriptionLine(measuredSph, measuredCylRaw, measuredAxisRaw)}（原始输入）→ 统一为${
        targetNegative ? "负" : "正"
      }柱镜记法后比对：${renderPrescriptionLine(mSph, mCyl, mAxis)}`
    : renderPrescriptionLine(mSph, mCyl, mAxis);

  const orderedAddLine =
    orderedAdd !== undefined ? ` / ADD ${formatSignedDiopter(orderedAdd)}` : "";
  const measuredAddLine =
    measuredAdd !== undefined ? ` / ADD ${formatSignedDiopter(measuredAdd)}` : "";

  const notes: string[] = [];
  notes.push(
    `球镜 / 子午线公差按「参考度数（两条主子午线中绝对值较大者 = ${formatSignedDiopter(
      higherMeridian
    )}）」确定：≤ 6.50D 时 ±0.13D，> 6.50D 时按 ±2%，故本例为 ${formatTolDiopter(sphereTol)}。`
  );
  notes.push(
    `柱镜公差按柱镜大小分段：≤ 2.00D ±0.13D、2.00–4.50D ±0.15D、> 4.50D ±4%；本例柱镜 ${formatDiopter(
      cylMag
    )} → ${formatTolDiopter(cylTol)}。`
  );
  notes.push(
    `轴位公差随柱镜增大而收紧：≤ 0.25D ±14°、≤ 0.50D ±7°、≤ 0.75D ±5°、≤ 1.50D ±3°、> 1.50D ±2°；本例 → ±${axisTol}°（柱镜越大，轴位偏一点影响越大）。`
  );
  if (orderedAdd !== undefined) {
    notes.push("下加光 ADD 公差：≤ 4.00D ±0.12D、> 4.00D ±0.18D。");
  }
  notes.push(
    "正、负柱镜记法描述同一副镜片；比对前会把实测处方统一到订单的柱镜记法，所以记法不同不会误判（转换可参考 prescription_transpose）。"
  );

  return textResult(`## 配镜处方公差核验（ANSI Z80.1 / ISO 21987）

> 把「订单处方（ordered）」与「到货实测（measured）」逐项比对，按国际公差标准判断单片是否合格。公差并非固定值：球镜越高、柱镜越大，允许的误差越宽（高度数改按百分比），而轴位公差随柱镜增大而收紧。以下为按通用阈值的估算，正式验收以相应标准原文与检测设备（焦度计）为准。

**输入**
- 订单处方（ordered）：${renderPrescriptionLine(orderedSph, orderedCyl, orderedAxis)}${orderedAddLine}
- 实测处方（measured）：${measuredLine}${measuredAddLine}
- 订单两条主子午线：沿轴位方向 ${formatSignedDiopter(m1)}、垂直方向 ${formatSignedDiopter(
    m2
  )}；参考度数（绝对值较大者）${formatSignedDiopter(higherMeridian)}

**逐项核验**
${renderBulletList(lines, "无可核验项目。")}

**结论**
- ${conclusion}

**说明**
${renderBulletList(notes, "核验完成。")}

**提醒**
- 公差针对「单片成镜度数」；一副眼镜还需核验瞳距 / 光心高度、棱镜、基弧、镜片厚度与外观，可配合 \`frame_fit_calculator\`、\`prism_resolver\`。
- 不同标准 / 年份的阈值略有差异，本工具用常见通用值做估算，不作为正式检测报告。
- 本工具只做科普核验，验收判定与处理请以专业机构和设备为准。`);
}

// 常见库存基弧档（前表面名义面度数，单位 D，越大越弯）。
const STOCK_BASE_CURVES = [0.5, 2, 4, 6, 8, 10];
// Vogel 经验常数。
const VOGEL_CONSTANT = 6;
// 现戴基弧与 best-form 偏差的耐受阈值（单位 D）：通常 ±2D 以内多可耐受。
const BC_DEVIATION_TOLERATED = 2.0;

// 把理想基弧就近归到库存档；按绝对差最近，相等时取更平（更小）者。
function nearestStockBaseCurve(ideal: number): number {
  let best = STOCK_BASE_CURVES[0];
  let bestDiff = Infinity;
  for (const bc of STOCK_BASE_CURVES) {
    const diff = Math.abs(bc - ideal);
    if (diff < bestDiff - 1e-9) {
      bestDiff = diff;
      best = bc;
    }
  }
  return best;
}

function handleBaseCurveAdvisor(args: ToolArgs): ToolResult {
  const sph = expectNumber(args, "sph", { min: -30, max: 30 });
  const cyl = optionalNumber(args, "cyl", { min: -10, max: 10 }) ?? 0;
  const currentBc = optionalNumber(args, "current_base_curve", { min: 0, max: 20 });

  const se = sph + cyl / 2;
  const isPlus = se >= 0;
  // Vogel 经验公式：正镜 ≈ SE + 6，负镜 ≈ SE/2 + 6。
  const idealBc = isPlus ? se + VOGEL_CONSTANT : se / 2 + VOGEL_CONSTANT;
  const recommendedBc = nearestStockBaseCurve(idealBc);

  const minStock = STOCK_BASE_CURVES[0];
  const maxStock = STOCK_BASE_CURVES[STOCK_BASE_CURVES.length - 1];
  const recIdx = STOCK_BASE_CURVES.indexOf(recommendedBc);
  const flatterBc = recIdx > 0 ? STOCK_BASE_CURVES[recIdx - 1] : undefined;

  // 处方画像。
  const seLabel =
    se > 0.05 ? "正镜（远视向）" : se < -0.05 ? "负镜（近视向）" : "接近平光";
  const magnitude = severityLabel(Math.abs(se));

  const notes: string[] = [];
  notes.push(
    `等效球镜 SE = SPH ${formatSignedDiopter(sph)}${
      cyl !== 0 ? ` + CYL ${formatSignedDiopter(cyl)} / 2` : ""
    } = ${formatSignedDiopter(se)}（${seLabel}）。`
  );
  notes.push(
    isPlus
      ? `Vogel 公式（正镜）：理想前表面基弧 ≈ SE + 6.00 = ${formatSignedDiopter(se)} + 6.00 ≈ ${formatDiopter(
          idealBc
        )}，就近归档为 **${formatDiopter(recommendedBc)}**。`
      : `Vogel 公式（负镜）：理想前表面基弧 ≈ SE/2 + 6.00 = (${formatSignedDiopter(
          se
        )})/2 + 6.00 ≈ ${formatDiopter(idealBc)}，就近归档为 **${formatDiopter(recommendedBc)}**。`
  );
  notes.push(
    "best-form（矫正曲面）原理：度数越正，最佳前表面越弯（基弧越大）；度数越负，最佳前表面越平（基弧越小）。配到位能把透过镜片周边时的斜向散光与度数误差压到最小。"
  );
  if (isPlus && Math.abs(se) >= 3) {
    notes.push(
      "高度正镜：best-form 基弧偏弯、镜片较「鼓」，若为了外观强行压平，会较快引入周边模糊；更薄 / 更平的外观通常靠非球面设计而非单纯压基弧来实现。"
    );
  }
  if (!isPlus && Math.abs(se) >= 3) {
    notes.push(
      "中高度负镜：best-form 基弧本就偏平，与「更薄、更平、更美观」的诉求方向一致——这也是高度近视片看起来较平的原因。"
    );
  }
  if (idealBc > maxStock + 1e-9) {
    notes.push(
      `理想基弧 ${formatDiopter(idealBc)} 已超出常见库存最弯档（${formatDiopter(
        maxStock
      )}），实际多用该最弯档或改用非球面 / 特殊片型。`
    );
  } else if (idealBc < minStock - 1e-9) {
    notes.push(
      `理想基弧 ${formatDiopter(idealBc)} 低于常见库存最平档（${formatDiopter(
        minStock
      )}），实际多用该最平档或更平的特殊基弧。`
    );
  }

  // 更平备选。
  let flatterLine: string;
  if (flatterBc !== undefined) {
    flatterLine = `**更平备选：${formatDiopter(
      flatterBc
    )}**——比推荐值平一档，镜片更薄、更贴脸、外观更好，但偏离 best-form，透过周边视物时的清晰度略降；对周边成像敏感者或高度数者不建议。`;
  } else {
    flatterLine = `已是最平的常见库存档（${formatDiopter(
      minStock
    )}），没有更平的备选；如需更平需走特殊片型。`;
  }

  // 现戴 / 对比基弧评估。
  const compareLines: string[] = [];
  if (currentBc !== undefined) {
    const dev = currentBc - recommendedBc;
    const absDev = Math.abs(dev);
    const direction = dev > 0.05 ? "偏弯" : dev < -0.05 ? "偏平" : "一致";
    compareLines.push(
      `现戴 / 对比基弧：${formatDiopter(currentBc)}，推荐 best-form：${formatDiopter(
        recommendedBc
      )}，偏差 ${formatDiopter(absDev)}（${direction}）。`
    );
    if (absDev <= BC_DEVIATION_TOLERATED + 1e-9) {
      compareLines.push(
        `偏差在约 ±${formatDiopter(
          BC_DEVIATION_TOLERATED
        )} 以内，多数人可耐受，换片通常无明显周边不适。`
      );
    } else {
      compareLines.push(
        `偏差超过约 ±${formatDiopter(
          BC_DEVIATION_TOLERATED
        )}，换到差异较大的基弧后，部分人会在周边视物时觉得「拉扯 / 变形 / 游移」，需要一段适应期；对基弧敏感者建议尽量贴近 best-form 或沿用原基弧。`
      );
    }
  }

  const compareBlock =
    compareLines.length > 0
      ? `\n\n**与现戴 / 对比基弧的比较**\n${renderBulletList(compareLines, "")}`
      : "";

  return textResult(`## 镜片基弧（前表面曲率 / base curve）选择建议

> best-form（矫正曲面）镜片把前表面弯度配到合适范围，能把透过镜片周边（斜向）视物时的斜向散光与度数误差降到最小。本工具用 Vogel 经验公式按等效球镜估算理想前表面基弧，再就近归到常见库存档。以下为经验估算，实际基弧还取决于厂家片型 / 非球面设计 / 加工，请以验光师与镜片厂商为准。

**输入**
- 处方：${renderPrescriptionLine(sph, cyl)}
- 等效球镜 SE：${formatSignedDiopter(se)}（${seLabel}，${magnitude}）
- 现戴 / 对比基弧：${currentBc !== undefined ? formatDiopter(currentBc) : "未提供"}

**推荐基弧（best-form）**
- **推荐前表面基弧：${formatDiopter(recommendedBc)}**（Vogel 理想值 ≈ ${formatDiopter(idealBc)}，就近归到库存档）
- ${flatterLine}
- 常见库存基弧档（前表面名义面度数）：${STOCK_BASE_CURVES.map((bc) => formatDiopter(bc)).join(" / ")}${compareBlock}

**说明**
${renderBulletList(notes, "数值看起来合理。")}

**提醒**
- Vogel 公式只是 best-form 的快速近似；厂商实际片型（尤其非球面 / 自由曲面）会按自家设计选基弧，可能与此略有出入。
- 前表面度数 F1 会影响镜片外形因子（放大率）与厚度：想看它对视网膜像放大 / 缩小的影响可配合 \`spectacle_magnification\`，看倾斜带来的如戴度数变化配合 \`lens_tilt_compensation\`，看厚度 / 减薄配合 \`lens_thickness_estimator\`。
- 本工具只做科普估算，不替代专业验光与镜片定制。`);
}

function acuityLevelLabel(decimal: number): string {
  if (decimal >= 1.0) return "正常或以上";
  if (decimal >= 0.8) return "接近正常";
  if (decimal >= 0.5) return "轻度下降";
  if (decimal >= 0.3) return "中度下降";
  if (decimal >= 0.1) return "明显下降";
  return "重度下降（低视力范围）";
}

function formatDecimalAcuity(decimal: number): string {
  return trimTrailingZeros(decimal.toFixed(2));
}

function handleVisualAcuityConverter(args: ToolArgs): ToolResult {
  const notation = expectEnum(args, "notation", [
    "decimal",
    "five_minute",
    "logmar",
    "snellen",
  ] as const);
  const value = expectNumber(args, "value");
  const snellenNumerator = optionalEnumNumber(args, "snellen_numerator", [20, 6]) ?? 20;

  // 先把任一记法统一换算成「小数视力 decimal」，再由它推出其余三种。
  let decimal: number;
  switch (notation) {
    case "decimal":
      if (value <= 0 || value > 3) throw new Error("小数视力 value 应在 0 到 3 之间");
      decimal = value;
      break;
    case "five_minute":
      if (value < 3 || value > 5.5) throw new Error("五分记录法 value 应在 3.0 到 5.5 之间");
      decimal = Math.pow(10, value - 5);
      break;
    case "logmar":
      if (value < -0.5 || value > 2.5) throw new Error("logMAR value 应在 -0.5 到 2.5 之间");
      decimal = Math.pow(10, -value);
      break;
    case "snellen":
      if (value <= 0) throw new Error("Snellen 分母 value 必须为正数");
      decimal = snellenNumerator / value;
      break;
  }

  const fiveMinute = 5 + Math.log10(decimal);
  const logmar = -Math.log10(decimal);
  const snellen20 = Math.round(20 / decimal);
  const snellen6 = Math.round((6 / decimal) * 10) / 10;

  const inputLine =
    notation === "snellen"
      ? `Snellen ${snellenNumerator}/${trimTrailingZeros(value.toFixed(2))}`
      : notation === "decimal"
        ? `小数记录 ${formatDecimalAcuity(value)}`
        : notation === "five_minute"
          ? `五分记录 ${trimTrailingZeros(value.toFixed(1))}`
          : `logMAR ${trimTrailingZeros(value.toFixed(2))}`;

  return textResult(`## 视力记录法换算

> 同一视力可用四种等价记法表示：**小数记录法**（国内视力表下排，如 1.0）、**五分记录法 / 对数记录法**（国内视力表上排，中国 GB 11533 标准，如 5.0）、**Snellen 分数**（欧美常用，如 20/20 或 6/6）、**logMAR**（科研统计常用，如 0.00）。换算关系：五分 L = 5 + lg(小数)，logMAR = −lg(小数)，Snellen = 分子 ÷ 小数。

**输入**
- ${inputLine}

**换算结果（四种等价记法）**
- 小数记录法：**${formatDecimalAcuity(decimal)}**
- 五分记录法（对数）：**${trimTrailingZeros(fiveMinute.toFixed(1))}**
- Snellen（美制/公制）：**20/${snellen20}** ≈ **6/${trimTrailingZeros(snellen6.toFixed(1))}**
- logMAR：**${trimTrailingZeros(logmar.toFixed(2))}**
- 视力水平：**${acuityLevelLabel(decimal)}**

**常用对照**
- 小数 1.0 = 五分 5.0 = 20/20 = 6/6 = logMAR 0.00（标准正常视力）
- 小数 0.5 = 五分 4.7 ≈ 20/40 = logMAR 0.30
- 小数 0.1 = 五分 4.0 = 20/200 = logMAR 1.00

**说明**
- 视力（矫正或裸眼）反映的是「看清的能力」，与验光度数（近视 / 远视多少度）不是一回事，同样视力可能对应不同度数。
- 每个方向的视标每小一行、logMAR 减 0.1，五分记录法每行差 0.1；不同视力表设计略有差异，换算值取近似。
- 本工具只做记法换算与科普，不替代专业验光；配镜请以主觉验光和矫正视力为准。`);
}

// 近视力换算：1M 视标在 1 m 处张角 5′；某距离近视力小数 = 测试距离(m) ÷ M 值。
const POINT_PER_M_UNIT = 8; // 印刷点数与 M 记法的常用近似：1M ≈ 8pt。

function handleNearAcuityConverter(args: ToolArgs): ToolResult {
  const notation = expectEnum(args, "notation", ["m_unit", "point", "decimal"] as const);
  const value = expectNumber(args, "value");
  const testDistanceCm = optionalNumber(args, "test_distance_cm", { min: 10, max: 100 }) ?? 40;
  const testDistM = testDistanceCm / 100;

  // 先把任一记法统一换算成「印张尺寸 M 值」，再由测试距离推出近视力小数与其余等效。
  let mValue: number;
  let inputLine: string;
  switch (notation) {
    case "m_unit":
      if (value < 0.1 || value > 20) throw new Error("M 记法 value 应在 0.1 到 20 之间");
      mValue = value;
      inputLine = `${trimTrailingZeros(value.toFixed(2))}M 视标`;
      break;
    case "point":
      if (value < 1 || value > 160) throw new Error("印刷点数 value 应在 1 到 160 之间");
      mValue = value / POINT_PER_M_UNIT;
      inputLine = `${trimTrailingZeros(value.toFixed(1))} pt 印刷字`;
      break;
    case "decimal":
      if (value <= 0 || value > 2) throw new Error("近视力小数 value 应在 0 到 2 之间");
      mValue = testDistM / value;
      inputLine = `近视力小数 ${formatDecimalAcuity(value)}`;
      break;
  }

  const decimal = testDistM / mValue;
  const pointSize = mValue * POINT_PER_M_UNIT;
  const fiveMinute = 5 + Math.log10(decimal);
  const logmar = -Math.log10(decimal);
  const snellen20 = Math.round(20 / decimal);

  return textResult(`## 近用视力（近视力表）记法换算

> 近视力卡常用三种写法：**M 记法**（国际标准，1M 视标在 1 m 处张角 5′）、**印刷点数 pt**（如 8pt，接近报纸正文）、直接的**近视力小数**。看近的清晰与距离有关，所以近视力必须连同测试距离一起看。核心换算：**该距离近视力小数 = 测试距离(m) ÷ M 值**，点数 ≈ M × ${POINT_PER_M_UNIT}。

**输入**
- ${inputLine} @ 测试距离 ${trimTrailingZeros(testDistanceCm.toFixed(0))} cm

**换算结果（测试距离 ${trimTrailingZeros(testDistanceCm.toFixed(0))} cm）**
- 印张尺寸（M 记法）：**${trimTrailingZeros(mValue.toFixed(2))} M**
- 印刷点数（约）：**${trimTrailingZeros(pointSize.toFixed(0))} pt**
- 该距离近视力（小数）：**${formatDecimalAcuity(decimal)}**
- Snellen 等效：**20/${snellen20}**
- logMAR：**${trimTrailingZeros(logmar.toFixed(2))}** ，五分记录：**${trimTrailingZeros(fiveMinute.toFixed(1))}**
- 近视力水平：**${acuityLevelLabel(decimal)}**

**常用近视力对照（约 40 cm）**
| M 记法 | 点数(pt) | Jaeger(约) | Snellen 等效 | 小数 |
| --- | --- | --- | --- | --- |
| 0.4M | 3pt | J1 | 20/20 | 1.0 |
| 0.5M | 4pt | J2 | 20/25 | 0.8 |
| 0.6M | 5pt | J3 | 20/30 | 0.67 |
| 0.8M | 6pt | J5 | 20/40 | 0.5 |
| 1.0M | 8pt | J6 | 20/50 | 0.4 |
| 1.6M | 12pt | J10 | 20/80 | 0.25 |
| 2.0M | 16pt | J12 | 20/100 | 0.2 |

**说明**
- M 记法最标准、可换算：某测试距离的近视力小数 = 测试距离(m) ÷ M 值，所以同一 M 视标测得越远、视力数值越好。
- 点数由 1M ≈ ${POINT_PER_M_UNIT}pt 的常用近似推得，仅供粗略参考。
- Jaeger（J1–J16）各家近视力卡并不统一，上表仅为常见近似，换用不同卡片时以卡片自带的 M / Snellen 标注为准。
- 近视力与远视力（见 visual_acuity_converter）可能不同；中老年看近变差多与老花（调节力不足）有关，可配合 reading_add_estimator、accommodation_amplitude 评估。
- 本工具只做记法换算与科普，不替代专业验光；配镜请以主觉验光和矫正视力为准。`);
}

// 低于该阈值的分量视为 0，避免浮点误差把 90°/180° 等纯方向算出极小的杂散分量。
const PRISM_COMPONENT_EPSILON = 0.005;
// 处方棱镜常用的最小步进（Δ），用于给出便于书写的取整值。
const PRISM_STEP = 0.25;

function formatPrism(value: number): string {
  return `${trimTrailingZeros(value.toFixed(2))}Δ`;
}

function roundToStep(value: number, step: number): number {
  return Math.round(value / step) * step;
}

/** 由有符号分量 (x=颞侧为正, y=上为正) 给出中文基底方向描述。 */
function describePrismBase(x: number, y: number): string {
  const hz = Math.abs(x) < PRISM_COMPONENT_EPSILON ? "" : x > 0 ? "颞侧(base-out)" : "鼻侧(base-in)";
  const vt = Math.abs(y) < PRISM_COMPONENT_EPSILON ? "" : y > 0 ? "上方(base-up)" : "下方(base-down)";
  if (hz && vt) return `${hz} 偏 ${vt}`;
  return hz || vt || "无（棱镜为 0）";
}

function handlePrismResolver(args: ToolArgs): ToolResult {
  const mode = expectEnum(args, "mode", ["combine", "resolve"] as const);
  return mode === "combine" ? prismCombine(args) : prismResolve(args);
}

function prismCombine(args: ToolArgs): ToolResult {
  const horizontal = optionalNumber(args, "horizontal", { min: 0, max: 50 }) ?? 0;
  const vertical = optionalNumber(args, "vertical", { min: 0, max: 50 }) ?? 0;
  const horizontalBase = optionalEnum(args, "horizontal_base", ["in", "out"] as const);
  const verticalBase = optionalEnum(args, "vertical_base", ["up", "down"] as const);

  if (horizontal === 0 && vertical === 0) {
    throw new Error("水平与垂直棱镜不能同时为 0，至少提供一个非零分量");
  }
  if (horizontal > 0 && horizontalBase === undefined) {
    throw new Error("提供水平棱镜时必须指定基底方向 horizontal_base（in=鼻侧 / out=颞侧）");
  }
  if (vertical > 0 && verticalBase === undefined) {
    throw new Error("提供垂直棱镜时必须指定基底方向 vertical_base（up=上 / down=下）");
  }

  // x：颞侧(base-out)为正、鼻侧(base-in)为负；y：上(base-up)为正、下(base-down)为负。
  const x = horizontal * (horizontalBase === "in" ? -1 : 1);
  const y = vertical * (verticalBase === "down" ? -1 : 1);
  const magnitude = Math.hypot(x, y);
  let angle = (Math.atan2(y, x) * 180) / Math.PI;
  if (angle < 0) angle += 360;

  const roundedMag = roundToStep(magnitude, PRISM_STEP);
  const inputParts: string[] = [];
  if (horizontal > 0) {
    inputParts.push(`水平 ${formatPrism(horizontal)} 基底朝${horizontalBase === "in" ? "鼻侧(base-in)" : "颞侧(base-out)"}`);
  }
  if (vertical > 0) {
    inputParts.push(`垂直 ${formatPrism(vertical)} 基底朝${verticalBase === "up" ? "上(base-up)" : "下(base-down)"}`);
  }

  const bothNonZero = horizontal > 0 && vertical > 0;
  const notes: string[] = [];
  if (bothNonZero) {
    notes.push(
      `合成大小 = √(${trimTrailingZeros(horizontal.toFixed(2))}² + ${trimTrailingZeros(vertical.toFixed(2))}²) = ${trimTrailingZeros(magnitude.toFixed(4))} ≈ **${formatPrism(magnitude)}**。`
    );
    notes.push(
      `方向角 = atan2(${trimTrailingZeros(y.toFixed(2))}, ${trimTrailingZeros(x.toFixed(2))}) = **${trimTrailingZeros(angle.toFixed(1))}°**（约定：颞侧=0°、上=90°、鼻侧=180°、下=270°，逆时针）。`
    );
    notes.push(
      `写处方多把斜向棱镜拆成水平 + 垂直两项分别书写（即此处的输入），合棱镜主要用于理解实际的棱镜方向与总量。`
    );
  } else {
    notes.push("只有单一方向的分量，合棱镜大小与方向即等于该分量本身。");
  }

  return textResult(`## 棱镜合成（水平 + 垂直 → 合棱镜）

> 处方棱镜可拆成水平分量（基底朝鼻侧 base-in / 颞侧 base-out）与垂直分量（基底朝上 base-up / 下 base-down），两者按**向量相加**。合棱镜大小 = √(水平² + 垂直²)，方向角按「颞侧=0°、上=90°、鼻侧=180°、下=270°，逆时针」几何约定度量。

**输入**
- ${inputParts.join("\n- ")}

**合成结果**
- 合棱镜大小：**${formatPrism(magnitude)}**（取 0.25Δ 步进约 ${formatPrism(roundedMag)}）
- 方向角：**${trimTrailingZeros(angle.toFixed(1))}°**
- 基底方向：**${describePrismBase(x, y)}**

**计算过程**
${renderBulletList(notes, "—")}

**说明**
- base-in / base-out 以鼻子为参照，左右眼含义一致，不存在歧义；而临床 360° 基底角记法左右眼起算方向不同，故此处改用 in/out/up/down 分量 + 本工具的几何角一并表述。
- 实际书写处方时棱镜多按 0.25Δ 取整；分别标注水平与垂直分量比只写合棱镜更不易出错。
- 本工具只做棱镜向量换算与科普，不替代验光与处方，棱镜处方须由专业人员开具。`);
}

function prismResolve(args: ToolArgs): ToolResult {
  const magnitude = expectNumber(args, "magnitude", { min: 0.01, max: 50 });
  const angle = expectNumber(args, "angle", { min: 0, max: 360 });

  const rad = (angle * Math.PI) / 180;
  const x = magnitude * Math.cos(rad); // 颞侧为正
  const y = magnitude * Math.sin(rad); // 上为正
  const horizontal = Math.abs(x);
  const vertical = Math.abs(y);

  const hzLine =
    horizontal < PRISM_COMPONENT_EPSILON
      ? "水平分量：**0**（纯垂直棱镜）"
      : `水平分量：**${formatPrism(horizontal)}** 基底朝${x > 0 ? "颞侧(base-out)" : "鼻侧(base-in)"}（取 0.25Δ 步进约 ${formatPrism(roundToStep(horizontal, PRISM_STEP))}）`;
  const vtLine =
    vertical < PRISM_COMPONENT_EPSILON
      ? "垂直分量：**0**（纯水平棱镜）"
      : `垂直分量：**${formatPrism(vertical)}** 基底朝${y > 0 ? "上(base-up)" : "下(base-down)"}（取 0.25Δ 步进约 ${formatPrism(roundToStep(vertical, PRISM_STEP))}）`;

  return textResult(`## 棱镜分解（合棱镜 → 水平 + 垂直）

> 把一个斜向的合棱镜按方向角分解回水平、垂直两个分量，便于磨房分别加工或书写处方。水平分量 = 大小 × cos(角度)，垂直分量 = 大小 × sin(角度)；角度约定「颞侧=0°、上=90°、鼻侧=180°、下=270°，逆时针」。

**输入**
- 合棱镜大小：${formatPrism(magnitude)}
- 方向角：${trimTrailingZeros(angle.toFixed(1))}°（基底朝 ${describePrismBase(x, y)}）

**分解结果**
- ${hzLine}
- ${vtLine}

**计算过程**
- 水平 = ${formatPrism(magnitude)} × cos(${trimTrailingZeros(angle.toFixed(1))}°) = ${trimTrailingZeros(x.toFixed(4))}（${x >= 0 ? "颞侧 base-out" : "鼻侧 base-in"}）
- 垂直 = ${formatPrism(magnitude)} × sin(${trimTrailingZeros(angle.toFixed(1))}°) = ${trimTrailingZeros(y.toFixed(4))}（${y >= 0 ? "上 base-up" : "下 base-down"}）
- 自检：√(水平² + 垂直²) = ${trimTrailingZeros(Math.hypot(x, y).toFixed(2))} 应等于合棱镜大小 ${trimTrailingZeros(magnitude.toFixed(2))}。

**说明**
- base-in / base-out 以鼻子为参照，左右眼含义一致；临床 360° 基底角记法左右眼起算不同，使用时请结合是左眼还是右眼。
- 处方棱镜通常按 0.25Δ 取整书写。
- 本工具只做棱镜向量换算与科普，不替代验光与处方。`);
}

// Hofstetter 调节幅度经验公式系数（单位 D，随年龄线性下降）。
const HOFSTETTER_MIN_BASE = 15;
const HOFSTETTER_MIN_SLOPE = 0.25;
const HOFSTETTER_AVG_BASE = 18.5;
const HOFSTETTER_AVG_SLOPE = 0.3;
const HOFSTETTER_MAX_BASE = 25;
const HOFSTETTER_MAX_SLOPE = 0.4;
// 舒适持续用眼原则：只动用约一半调节力，另一半留作储备。
const ACCOMMODATION_RESERVE_FRACTION = 0.5;
const ACCOMMODATION_STEP_D = 0.25;

/** Hofstetter 公式：给定年龄与系数算出调节幅度（D），并封底到 0。 */
function hofstetterAmplitude(age: number, base: number, slope: number): number {
  return Math.max(base - slope * age, 0);
}

/** 由调节力（D）换算眼睛能看清的最近距离（cm）；调节力≤0 时无法看清。 */
function amplitudeToDistanceCm(amplitudeD: number): number | undefined {
  return amplitudeD > 0 ? 100 / amplitudeD : undefined;
}

function formatAccommodationDistance(distanceCm: number | undefined): string {
  if (distanceCm === undefined) {
    return "无法看清（调节力已近耗竭）";
  }
  return `${trimTrailingZeros(distanceCm.toFixed(1))} cm`;
}

function handleAccommodationAmplitude(args: ToolArgs): ToolResult {
  const age = expectNumber(args, "age", { min: 5, max: 120, integer: true });
  const workingCm = optionalNumber(args, "working_distance_cm", { min: 10, max: 200 });

  const minAmp = hofstetterAmplitude(age, HOFSTETTER_MIN_BASE, HOFSTETTER_MIN_SLOPE);
  const avgAmp = hofstetterAmplitude(age, HOFSTETTER_AVG_BASE, HOFSTETTER_AVG_SLOPE);
  const maxAmp = hofstetterAmplitude(age, HOFSTETTER_MAX_BASE, HOFSTETTER_MAX_SLOPE);

  const npaCm = amplitudeToDistanceCm(avgAmp);
  const comfortReserveD = avgAmp * ACCOMMODATION_RESERVE_FRACTION;
  const comfortNearestCm = amplitudeToDistanceCm(comfortReserveD);

  const notes: string[] = [];

  if (age < PRESBYOPIA_ONSET_AGE) {
    notes.push(
      `${age} 岁调节力通常仍较充足；随年龄增长，平均调节幅度约每年下降 ${trimTrailingZeros(
        HOFSTETTER_AVG_SLOPE.toFixed(2)
      )}D，调节近点会逐渐后移，约 40 岁后看近开始费力，即老视（老花）。`
    );
  } else {
    notes.push(
      `${age} 岁平均调节幅度已降至约 ${formatDiopter(
        avgAmp
      )}，调节近点后移到约 ${formatAccommodationDistance(
        npaCm
      )}，看近费力属正常老视表现，可用近附加（老花镜 / 渐进）补偿。`
    );
  }

  notes.push(
    `舒适持续用眼一般只动用约一半调节力（另一半留作储备），因此长时间看清的最近距离（约 ${formatAccommodationDistance(
      comfortNearestCm
    )}）比生理近点更远；看得清一时，不代表能久看不累。`
  );

  let demandBlock = "";
  if (workingCm !== undefined) {
    const demandD = 100 / workingCm;
    let status: string;
    if (demandD <= comfortReserveD + 1e-9) {
      status = "舒适（调节需求在「一半调节力」的储备之内，可较久用眼）";
    } else if (demandD <= avgAmp + 1e-9) {
      status = "偏吃力（动用了一半以上调节力，储备不足，久看易疲劳）";
    } else {
      status = "超出平均调节力（这个距离已难以持续看清）";
    }

    let addLine = "";
    if (demandD > comfortReserveD + 1e-9) {
      const rawAdd = demandD - comfortReserveD;
      const add = Math.round(rawAdd / ACCOMMODATION_STEP_D) * ACCOMMODATION_STEP_D;
      if (add > 0) {
        addLine = `\n- 建议近附加（补足储备）：约 **+${trimTrailingZeros(
          add.toFixed(2)
        )}D**，让该距离用眼重新留出约一半调节储备（与 reading_add_estimator 的按年龄估算可互相印证）`;
        notes.push(
          "该距离下调节储备不足，可考虑在看近时叠加近附加（下加光）；具体度数仍以主觉验光试戴为准。"
        );
      }
    }

    demandBlock = `

**在 ${trimTrailingZeros(workingCm.toFixed(0))} cm 处**
- 该距离的调节需求：**${formatDiopter(demandD)}**（需求 = 100 ÷ 距离cm）
- 状态：**${status}**${addLine}`;
  } else {
    notes.push(
      "如需判断某个用眼距离是否舒适、是否需要近附加，请一并提供 working_distance_cm。"
    );
  }

  const workingLine =
    workingCm !== undefined ? `\n- 主要用眼距离：${trimTrailingZeros(workingCm.toFixed(0))} cm` : "";

  return textResult(`## 调节幅度（Amplitude of Accommodation）评估

> 眼睛把焦点从远处调近的最大屈光能力叫「调节力」，随年龄下降。以下用 Hofstetter 经验公式按年龄估算调节幅度：最小 = 15 − 0.25×年龄，平均 = 18.5 − 0.30×年龄，最大 = 25 − 0.40×年龄（单位 D）。调节近点 = 100 ÷ 调节幅度（cm）。仅供科普参考，实际以主觉验光和调节功能检查为准。

**输入**
- 年龄：${age} 岁${workingLine}

**估算调节幅度**
- 最小（Hofstetter 下限）：**${formatDiopter(minAmp)}**
- 平均（预期值）：**${formatDiopter(avgAmp)}**
- 最大（上限）：**${formatDiopter(maxAmp)}**
- 调节近点（按平均调节力）：**${formatAccommodationDistance(npaCm)}**
- 舒适持续用眼最近距离（保留一半调节力）：**${formatAccommodationDistance(comfortNearestCm)}**${demandBlock}

**说明**
${renderBulletList(notes, "评估完成。")}

**提醒**
- 调节幅度是双眼看近的生理能力，个体差异较大，Hofstetter 公式只给人群平均趋势。
- 突然、单眼或快速加重的看近困难，或伴随头痛、复视、视物变形，应先就医排查，而非仅配老花镜。
- 本工具只做科普参考，不替代验光师 / 医生。`);
}

const SUNGLASS_ENV_BASE_CATEGORY: Record<string, number> = {
  indoor_night: 0,
  overcast: 1,
  sunny: 2,
  bright: 3,
  snow_water: 4,
};

const SUNGLASS_CATEGORY_VLT: Record<number, string> = {
  0: "80%–100%",
  1: "43%–80%",
  2: "18%–43%",
  3: "8%–18%",
  4: "3%–8%",
};

const SUNGLASS_CATEGORY_LABEL: Record<number, string> = {
  0: "0 类（近无色 / 极浅）",
  1: "1 类（浅色）",
  2: "2 类（中等）",
  3: "3 类（深色）",
  4: "4 类（极深）",
};

const SUNGLASS_CATEGORY_SCENE: Record<number, string> = {
  0: "室内、夜间、黄昏等几乎无强光的场合（更接近防护 / 装饰片）",
  1: "阴天、多云、光线较弱的白天",
  2: "一般晴天、日常户外活动",
  3: "强烈日照：正午、盛夏、海边与开阔水面 / 水泥地反光",
  4: "极强光：雪地、冰川、高原、沙漠、开阔水面（透光极低，不可开车佩戴）",
};

const SUNGLASS_ENV_LABEL: Record<string, string> = {
  indoor_night: "室内 / 夜间 / 黄昏",
  overcast: "阴天 / 多云 / 光线较弱的白天",
  sunny: "普通晴天 / 日常户外",
  bright: "强烈日照（正午、盛夏、海边城市）",
  snow_water: "雪地 / 高原 / 水面 / 沙漠（极强反射光）",
};

function handleSunglassTintGuide(args: ToolArgs): ToolResult {
  const environment = expectEnum(args, "environment", [
    "indoor_night",
    "overcast",
    "sunny",
    "bright",
    "snow_water",
  ] as const);
  const sensitivity = optionalEnum(args, "light_sensitivity", ["normal", "high"] as const) ?? "normal";
  const driving = optionalBoolean(args, "driving") ?? false;
  const hasPrescription = optionalBoolean(args, "has_prescription") ?? false;

  const baseCategory = SUNGLASS_ENV_BASE_CATEGORY[environment];
  const nightDriving = driving && environment === "indoor_night";
  const dayDriving = driving && environment !== "indoor_night";

  const adjustNotes: string[] = [];
  let category = baseCategory;

  if (sensitivity === "high") {
    const bumped = Math.min(4, baseCategory + 1);
    if (bumped !== category) {
      category = bumped;
      adjustNotes.push(
        `因畏光 / 对强光敏感，在环境基准（${SUNGLASS_CATEGORY_LABEL[baseCategory]}）上再调深一档到 ${SUNGLASS_CATEGORY_LABEL[category]}，减少刺眼感。`
      );
    } else {
      adjustNotes.push("已是最深的 4 类，畏光也无需再往上调。");
    }
  }

  if (dayDriving && category === 4) {
    category = 3;
    adjustNotes.push(
      "驾驶用途：4 类（极深）镜片透光过低、法规不允许开车佩戴，已改为最深可用于白天驾驶的 3 类。"
    );
  }

  if (nightDriving) {
    category = 0;
    adjustNotes.push(
      "夜间 / 昏暗驾驶：只用无色（0 类）或很浅的镜片，切勿戴深色太阳镜；黄色「夜视镜」并不能真正提升夜间安全。"
    );
  }

  // 镜片颜色建议
  const colorRecs: string[] = [];
  if (nightDriving) {
    colorRecs.push("夜间驾驶不建议任何深色染色片，选无色片（可加减反射膜降低对向车灯眩光）即可。");
  } else if (environment === "indoor_night") {
    colorRecs.push("此环境基本用不到太阳镜色片；若为室内防护 / 装饰，选极浅的浅色片即可。");
  } else {
    if (dayDriving) {
      colorRecs.push("灰色（中性灰）：**首选**，真实还原颜色、不改变红绿灯等信号色，最适合驾驶与日常通用。");
      colorRecs.push("茶 / 棕色：增强对比与层次感、滤蓝光，看清路面与远处更清晰，多云或强反光下尤佳（轻微偏暖色）。");
    } else if (environment === "snow_water" || environment === "bright") {
      colorRecs.push("茶 / 棕色：增强对比、压暗强反光，雪地与水面看清地形更从容。");
      colorRecs.push("灰色（中性灰）：真实还原颜色、通用耐看，强光下同样适用。");
    } else if (environment === "overcast") {
      colorRecs.push("茶 / 棕色或黄 / 琥珀色：在阴天、雾天等低照度下提升对比、让画面更「通透」（黄色会明显偏色，仅适合弱光）。");
      colorRecs.push("灰色：若只想略微减光又不偏色，浅灰也可。");
    } else {
      colorRecs.push("灰色（中性灰）：通用首选，真实还原颜色，日常晴天最省心。");
      colorRecs.push("茶 / 棕色或墨绿色：想要更强对比或更耐看的色调时可选，墨绿色彩还原也不错。");
    }
    colorRecs.push("避免：明亮日照或夜间驾驶时用黄 / 琥珀色（偏色且减光有限）；追求还原真实色彩时避免彩色炫彩膜。");
  }

  // 偏光建议
  let polarizedBlock: string;
  const polarizedWorthIt = !nightDriving && environment !== "indoor_night" && category >= 2;
  if (nightDriving || environment === "indoor_night") {
    polarizedBlock =
      "- 偏光：此环境无需偏光（夜间 / 室内没有强反射眩光，偏光还会让本就暗的画面更暗）。";
  } else if (polarizedWorthIt) {
    polarizedBlock =
      "- 偏光：**建议**。能滤掉水面、雪地、湿滑路面与前车玻璃的反射眩光，看得更清也更省眼力。\n- 偏光注意：会让手机 / 汽车中控 / 仪表等液晶屏变暗甚至看不清；需要频繁看液晶屏者、飞行员慎选；部分挡风玻璃 / 车窗会出现应力彩纹。";
  } else {
    polarizedBlock =
      "- 偏光：可选。光线不算强时偏光收益有限；若常遇水面 / 湿路反光也可以选，但注意它会让液晶屏（手机 / 车机 / 仪表）变暗难看清。";
  }

  // 变色片与带度数选配
  let prescriptionBlock = "";
  if (hasPrescription) {
    const prescLines: string[] = [
      "定制带度数太阳镜（染色片，可叠加偏光 / 变色）：户外看得清又护眼，最直接。",
      "变色片（光致变色，一副室内外通用）：方便，但变色偏慢、夏天高温下变得不够深，且**多数变色片在车内不会变深**（挡风玻璃挡掉了触发变色的紫外线），不适合当驾驶太阳镜。",
      "磁吸太阳镜夹片 / 偏光套镜：保留原近视镜，户外临时加一层，性价比高、便于收纳。",
    ];
    if (category >= 3) {
      prescLines.push("度数较高时深色染色片的边缘会更明显、更重，可选更高折射率（如 1.67 / 1.74）减薄，参考 lens_thickness_estimator。");
    }
    prescriptionBlock = `

**带度数（近视 / 散光 / 老花）选配**
${renderBulletList(prescLines, "按度数与预算在带度数太阳镜、变色片、磁吸夹片间选择。")}`;
  }

  // 驾驶合规提示
  let drivingLegalLine = "";
  if (dayDriving) {
    drivingLegalLine =
      "\n- 白天驾驶：0–3 类均可，**切勿使用 4 类**（透光过低、法规不允许开车佩戴）。";
  } else if (nightDriving) {
    drivingLegalLine =
      "\n- 夜间 / 昏暗驾驶：只用无色（0 类）或很浅的镜片，切勿戴深色太阳镜。";
  }

  const adjustBlock =
    adjustNotes.length > 0
      ? `\n\n**推荐分类的调整**\n${renderBulletList(adjustNotes, "无额外调整。")}`
      : "";

  return textResult(`## 太阳镜镜片色号（透光率）与颜色选择

> 太阳镜镜片按可见光透过率（VLT）分为 ISO 12312-1 的 0–4 类，数字越大越深、透光越低。分类只表示「有多暗」，**不代表防紫外线**——任何太阳镜都应达到 UV400，否则镜片一暗、瞳孔放大，进入眼内的紫外线反而更多。以下为选购科普，不替代验光与专业验配。

**输入**
- 用光环境：${SUNGLASS_ENV_LABEL[environment]}
- 光敏感度：${sensitivity === "high" ? "畏光 / 敏感" : "一般"}
- 用途：${driving ? (nightDriving ? "夜间 / 昏暗驾驶" : "白天驾驶") : "非驾驶（日常 / 户外）"}
- 是否带度数：${hasPrescription ? "需要带度数" : "无需度数（平光）"}

**推荐镜片分类（色号）**
- 分类：**${SUNGLASS_CATEGORY_LABEL[category]}**
- 可见光透过率（VLT）：**${SUNGLASS_CATEGORY_VLT[category]}**
- 适用场景：${SUNGLASS_CATEGORY_SCENE[category]}${adjustBlock}

**镜片颜色建议**
${renderBulletList(colorRecs, "按环境与个人喜好选择镜片颜色。")}

**偏光与功能**
${polarizedBlock}${drivingLegalLine}${prescriptionBlock}

**提醒**
- 认准 **UV400**（阻隔 400nm 以下紫外线）是硬指标，比颜色深浅更重要；廉价「墨镜」若不防紫外线，戴了比不戴更伤眼。
- 4 类镜片透光极低，仅用于雪山 / 高原 / 冰川等极端强光，**任何时候都不能开车佩戴**。
- 儿童、白内障术后、正在做眼病治疗者的太阳镜选择请遵医嘱。
- 本工具只做选购科普，不替代验光师 / 医生与实际试戴。`);
}

/** 镜片基材属性：折射率、阿贝数（越高色散越小）、抗冲击评价与一句话定位。 */
type LensMaterialKey = "cr39" | "trivex" | "pc" | "hi160" | "hi167" | "hi174" | "glass";
const LENS_MATERIALS: Record<
  LensMaterialKey,
  { name: string; index: string; abbe: number; impact: string; blurb: string }
> = {
  cr39: {
    name: "CR-39 普通树脂",
    index: "1.50",
    abbe: 58,
    impact: "一般",
    blurb: "光学清晰、阿贝数高、便宜；但同度数下更厚更不耐磨，适合低度数。",
  },
  trivex: {
    name: "Trivex",
    index: "1.53",
    abbe: 45,
    impact: "极高（抗冲击）",
    blurb: "轻、抗冲击强、阿贝数较高、自带 UV；适合无框 / 运动 / 儿童，价格偏高。",
  },
  pc: {
    name: "PC 聚碳酸酯",
    index: "1.59",
    abbe: 30,
    impact: "极高（抗冲击）",
    blurb: "抗冲击最强、轻、自带 UV、性价比高；阿贝数低、边缘色散明显，是安全 / 儿童 / 运动镜片首选。",
  },
  hi160: {
    name: "1.60 高折射树脂",
    index: "1.60",
    abbe: 42,
    impact: "中等",
    blurb: "减薄与性价比的通用甜点，适合中度数，阿贝数尚可。",
  },
  hi167: {
    name: "1.67 高折射树脂",
    index: "1.67",
    abbe: 32,
    impact: "偏低（较脆）",
    blurb: "中高度数明显减薄；阿贝数偏低、材料偏脆。",
  },
  hi174: {
    name: "1.74 高折射树脂",
    index: "1.74",
    abbe: 33,
    impact: "低（脆）",
    blurb: "最薄，适合高度数配小框；材料脆、阿贝数低、价格高。",
  },
  glass: {
    name: "玻璃",
    index: "1.52+",
    abbe: 59,
    impact: "极低（易碎）",
    blurb: "光学最佳、最耐磨；但重且易碎裂，现已基本被树脂取代。",
  },
};

const LENS_MATERIAL_FRAME_TYPES = ["full_rim", "half_rim", "rimless"] as const;
const LENS_MATERIAL_USAGES = ["general", "kids", "sports", "safety", "driving"] as const;
const LENS_MATERIAL_PRIORITIES = ["balanced", "thinnest", "clarity", "lightweight"] as const;

const LENS_MATERIAL_FRAME_LABEL: Record<(typeof LENS_MATERIAL_FRAME_TYPES)[number], string> = {
  full_rim: "全框",
  half_rim: "半框（尼龙丝）",
  rimless: "无框（钻孔）",
};
const LENS_MATERIAL_USAGE_LABEL: Record<(typeof LENS_MATERIAL_USAGES)[number], string> = {
  general: "日常",
  kids: "儿童",
  sports: "运动",
  safety: "安全防护",
  driving: "以驾驶为主",
};
const LENS_MATERIAL_PRIORITY_LABEL: Record<(typeof LENS_MATERIAL_PRIORITIES)[number], string> = {
  balanced: "均衡",
  thinnest: "尽量薄",
  clarity: "尽量清晰（看重阿贝数）",
  lightweight: "尽量轻",
};

/** 低阿贝数（≤35）材料在夜间强光下边缘色散 / 光晕更明显。 */
const LOW_ABBE_MATERIALS: LensMaterialKey[] = ["pc", "hi167", "hi174"];

function materialLine(key: LensMaterialKey): string {
  const m = LENS_MATERIALS[key];
  return `${m.name}（折射率 ${m.index}、阿贝数 ${m.abbe}、抗冲击 ${m.impact}）`;
}

type MaterialDecision = {
  primary: LensMaterialKey;
  reason: string;
  alternatives: LensMaterialKey[];
  avoid: Array<{ key: LensMaterialKey; reason: string }>;
  notes: string[];
};

function decideLensMaterial(
  power: number,
  frameType: (typeof LENS_MATERIAL_FRAME_TYPES)[number],
  usage: (typeof LENS_MATERIAL_USAGES)[number],
  priority: (typeof LENS_MATERIAL_PRIORITIES)[number]
): MaterialDecision {
  const safety = usage === "kids" || usage === "sports" || usage === "safety";
  const notes: string[] = [];

  let decision: MaterialDecision;

  if (safety) {
    let primary: LensMaterialKey;
    let reason: string;
    let alternatives: LensMaterialKey[];
    if (priority === "clarity") {
      primary = "trivex";
      alternatives = ["pc"];
      reason =
        "儿童 / 运动 / 安全场景必须抗冲击；Trivex 阿贝数(45)明显高于 PC(30)，边缘色散更少、光学更清晰。";
    } else if (priority === "lightweight") {
      primary = "trivex";
      alternatives = ["pc"];
      reason = "抗冲击优先；Trivex 密度更低更轻，阿贝数也高于 PC。";
    } else {
      primary = "pc";
      alternatives = ["trivex"];
      reason =
        "PC 抗冲击最强、轻、自带 UV、性价比高，是儿童 / 运动 / 安全镜片的默认之选；预算充足或看重清晰度可升级 Trivex。";
    }
    decision = {
      primary,
      reason,
      alternatives,
      avoid: [
        { key: "glass", reason: "易碎裂溅入眼睛，安全 / 运动 / 儿童场景绝对禁用。" },
        { key: "cr39", reason: "抗冲击性不足，不适合作为安全 / 运动 / 儿童镜片。" },
        { key: "hi167", reason: "材料偏脆，抗冲击不如 PC / Trivex，安全场景不建议。" },
        { key: "hi174", reason: "材料最脆，安全场景不建议。" },
      ],
      notes,
    };
    if (power >= 5) {
      notes.push(
        "PC / Trivex 折射率上限约 1.59 / 1.53，高度数下镜片会偏厚，建议缩小镜框、选全框控制厚度；安全场景仍以抗冲击优先，不要为减薄改用较脆的高折射片。"
      );
    }
    return decision;
  }

  if (frameType === "rimless") {
    const alternatives: LensMaterialKey[] = power >= 4 ? ["pc", "hi160"] : ["pc"];
    decision = {
      primary: "trivex",
      reason:
        "无框镜片靠螺丝在镜片上钻孔固定，需要韧性好、不易在孔位开裂的材料；Trivex 抗冲击、轻，且阿贝数(45)优于 PC，是无框首选。",
      alternatives,
      avoid: [
        { key: "glass", reason: "无框需在镜片上钻孔，玻璃极易在钻孔处崩裂。" },
        { key: "hi174", reason: "1.74 偏脆，无框钻孔与装拆时易崩边，不建议。" },
      ],
      notes,
    };
    if (power >= 4) {
      notes.push(
        "度数偏高时 Trivex / PC（≤1.59）会略厚；若更看重减薄，可退一步选 1.60（韧性尚可）并接受一定风险，仍应避开 1.67 / 1.74 等更脆材料，钻孔处务必留足余量。"
      );
    }
    return decision;
  }

  // 全框 / 半框：按度数为主，结合偏好
  let primary: LensMaterialKey;
  let reason: string;
  let alternatives: LensMaterialKey[];
  if (power < 2) {
    if (priority === "clarity") {
      primary = "cr39";
      alternatives = ["trivex"];
      reason = "度数不高，CR-39 阿贝数最高(58)、光学清晰，无需为减薄多花钱。";
    } else if (priority === "lightweight") {
      primary = "trivex";
      alternatives = ["hi160", "cr39"];
      reason = "度数不高时厚度不是问题，Trivex 更轻且抗冲击；也可用薄一点的 1.60。";
    } else {
      primary = "cr39";
      alternatives = ["hi160"];
      reason = "度数不高，CR-39 清晰便宜、性价比最高，普通树脂即可。";
    }
  } else if (power < 4) {
    primary = "hi160";
    alternatives = priority === "clarity" ? ["cr39", "trivex"] : ["cr39", "trivex"];
    reason = "中度数：1.60 是减薄与性价比的通用甜点，阿贝数(42)也不错。";
  } else if (power < 6) {
    primary = "hi167";
    alternatives = ["hi160"];
    reason = "中高度数：1.67 明显减薄，兼顾厚度与重量。";
  } else {
    primary = "hi174";
    alternatives = ["hi167"];
    reason = "高度数：1.74 最薄，配合小而贴合的镜框控制边缘厚度。";
  }

  const avoid: Array<{ key: LensMaterialKey; reason: string }> = [];
  if (frameType === "half_rim") {
    avoid.push({ key: "glass", reason: "半框靠尼龙丝嵌入镜片沟槽，玻璃在开槽处易崩边。" });
    if (primary === "hi174") {
      notes.push("半框开槽时 1.74 较脆，务必由熟练技师操作，或退一步选 1.67 更稳妥。");
    }
  } else {
    avoid.push({ key: "glass", reason: "玻璃重且易碎，现已基本被树脂取代，仅极端耐磨需求才考虑。" });
  }

  decision = { primary, reason, alternatives, avoid, notes };

  // 看重清晰度但落到低阿贝数材料时的提醒
  if (priority === "clarity" && LOW_ABBE_MATERIALS.includes(primary)) {
    notes.push(
      `你更看重清晰度：高折射率片阿贝数偏低（如 1.67≈32、1.74≈33），高度数时边缘可能有轻微色散；在厚度可接受的前提下，尽量选阿贝数更高的材料（如 1.60≈42 或 Trivex≈45）。`
    );
  }

  // 夜间驾驶对低阿贝数敏感
  if (usage === "driving" && LOW_ABBE_MATERIALS.includes(primary)) {
    notes.push(
      "夜间驾驶：低阿贝数材料（PC / 1.67 / 1.74）在对向车灯、路灯下边缘色散 / 光晕更明显；若以夜间驾驶为主且厚度允许，优先阿贝数更高的材料，并配好减反射膜。"
    );
  }

  return decision;
}

function handleLensMaterialAdvisor(args: ToolArgs): ToolResult {
  const sph = expectNumber(args, "sph", { min: -20, max: 12 });
  const cyl = optionalNumber(args, "cyl", { min: -8, max: 8 }) ?? 0;
  const frameType = optionalEnum(args, "frame_type", LENS_MATERIAL_FRAME_TYPES) ?? "full_rim";
  const usage = optionalEnum(args, "usage", LENS_MATERIAL_USAGES) ?? "general";
  const priority = optionalEnum(args, "priority", LENS_MATERIAL_PRIORITIES) ?? "balanced";

  const power = Math.max(Math.abs(sph), Math.abs(sph + cyl));
  const decision = decideLensMaterial(power, frameType, usage, priority);
  const primary = LENS_MATERIALS[decision.primary];

  const altBlock =
    decision.alternatives.length === 0
      ? "- 无特别备选，首选已覆盖需求。"
      : decision.alternatives
          .map((key) => `- ${materialLine(key)}：${LENS_MATERIALS[key].blurb}`)
          .join("\n");

  const avoidBlock =
    decision.avoid.length === 0
      ? "- 无明显禁忌材料。"
      : decision.avoid.map(({ key, reason }) => `- ${LENS_MATERIALS[key].name}：${reason}`).join("\n");

  const notesBlock =
    decision.notes.length === 0 ? "" : `\n\n**场景提醒**\n${renderBulletList(decision.notes, "")}`;

  return textResult(`## 镜片材料（基材）选择顾问

> 镜片材料决定「多厚、多重、多抗摔、边缘色散明显不明显」。折射率越高越薄，但阿贝数（衡量色散，越高越好）往往越低、材料也可能更脆。PC 与 Trivex 抗冲击最好且自带 UV，是儿童 / 运动 / 安全场景的必选。以下为选购科普，最终以验光师与实际试戴为准。

**输入参数**
- 球镜：${formatSignedDiopter(sph)}
- 柱镜：${cyl === 0 ? "无明显散光" : formatSignedDiopter(cyl)}
- 参考功率（最大子午线）：${formatDiopter(power)}
- 镜框类型：${LENS_MATERIAL_FRAME_LABEL[frameType]}
- 使用场景：${LENS_MATERIAL_USAGE_LABEL[usage]}
- 取舍偏好：${LENS_MATERIAL_PRIORITY_LABEL[priority]}

**推荐材料**
- 首选：**${materialLine(decision.primary)}**
- 原因：${decision.reason}

**备选**
${altBlock}

**不建议**
${avoidBlock}${notesBlock}

**通用提醒**
- PC 与 Trivex 本身即阻隔紫外线，无需额外加 UV 镀膜；但耐磨性一般，建议加硬膜。
- 材料只决定基材属性；防蓝光、变色、偏振、减反射等是镀膜/功能，另见 lens_coating_advisor；想量化不同折射率的厚度差异见 lens_thickness_estimator。
- 高折射率减薄的同时密度通常更高，减重幅度往往小于减薄幅度，别只盯折射率。
- 本工具只做选购科普，不替代验光师与实际试戴。`);
}

// |SE| 小于此阈值视为正视（接近平光）。
const CLEAR_VISION_EMMETROPIA_D = 0.25;

/** 把距离(cm)渲染为易读文本：≥100cm 时同时给出米，保留一位小数去尾零。 */
function formatRangeDistance(distanceCm: number): string {
  const cm = `${trimTrailingZeros(distanceCm.toFixed(1))} cm`;
  if (distanceCm >= 100) {
    const m = trimTrailingZeros((distanceCm / 100).toFixed(2));
    return `${m} m（${cm}）`;
  }
  return cm;
}

function handleClearVisionRange(args: ToolArgs): ToolResult {
  const sph = expectNumber(args, "sph", { min: -30, max: 30 });
  const cyl = optionalNumber(args, "cyl", { min: -10, max: 10 }) ?? 0;
  const age = optionalNumber(args, "age", { min: 5, max: 120, integer: true });

  const se = sph + cyl / 2;
  const hasCyl = cyl !== 0;
  const amp =
    age !== undefined ? hofstetterAmplitude(age, HOFSTETTER_AVG_BASE, HOFSTETTER_AVG_SLOPE) : undefined;

  let stateLabel: string;
  const rangeLines: string[] = [];
  const notes: string[] = [];

  if (se <= -CLEAR_VISION_EMMETROPIA_D) {
    // 近视：有真实远点。
    const m = Math.abs(se);
    const farPointCm = 100 / m;
    stateLabel = `${severityLabel(m)}近视（SE ${formatSignedDiopter(se)}）`;
    rangeLines.push(
      `远点（能看清的最远处）：**${formatRangeDistance(farPointCm)}**；再远就模糊，看远需要戴镜矫正。`
    );
    if (amp !== undefined) {
      const nearPointCm = 100 / (m + amp);
      rangeLines.push(
        `近点（能看清的最近处）：**${formatRangeDistance(nearPointCm)}**（动用全部约 ${formatDiopter(amp)} 调节力）。`
      );
      rangeLines.push(
        `清晰范围：约 **${formatRangeDistance(nearPointCm)} ～ ${formatRangeDistance(farPointCm)}**，这段之内裸眼相对清楚，之外模糊。`
      );
    } else {
      rangeLines.push("近点（最近清晰处）取决于调节力：填入 age 可估算最近清晰距离。");
    }
    notes.push(
      "裸眼在远点以内都相对清楚——这正是「近视的人摘镜看手机 / 看书反而清楚」的原因：近距离恰好落在清晰范围内，看远才需要戴镜。"
    );
    notes.push(
      `近视度数越高远点越近（100 ÷ 度数）：${formatSignedDiopter(se)} 对应远点约 ${formatRangeDistance(farPointCm)}，裸眼能看清的范围越小、越贴近眼前。`
    );
    if (amp !== undefined) {
      notes.push("随年龄增长调节力下降，近点会外移（摘镜能看清的最近处变远）；但远点只由度数决定，不随年龄变化。");
    }
  } else if (se >= CLEAR_VISION_EMMETROPIA_D) {
    // 远视：无真实远点，需动用调节力。
    const h = se;
    stateLabel = `${severityLabel(h)}远视（SE ${formatSignedDiopter(se)}）`;
    if (amp === undefined) {
      rangeLines.push(
        `远视没有近视那样的真实远点：焦点落在视网膜之后，裸眼需先动用约 ${formatDiopter(h)} 的调节力才能看清远处。能否看清、以及最近清晰距离都取决于调节力（年龄）——请填入 age 做估算。`
      );
      notes.push("年轻人调节力充足时可代偿远视、看似正常，但长时间用眼易疲劳、头痛。");
      notes.push("隐性远视常在年轻时被调节代偿而漏诊，建议散瞳验光确认真实度数。");
    } else if (amp >= h) {
      const residual = amp - h;
      rangeLines.push(
        `看远：动用约 ${formatDiopter(h)} 调节力后**可看清远处**（调节代偿）。`
      );
      if (residual > 0) {
        const nearPointCm = 100 / residual;
        rangeLines.push(
          `近点（能看清的最近处）：**${formatRangeDistance(nearPointCm)}**（代偿远视后剩余约 ${formatDiopter(residual)} 调节力）。`
        );
        rangeLines.push(
          `清晰范围：约 **${formatRangeDistance(nearPointCm)} 以外**，但全程都在动用调节、容易疲劳。`
        );
      } else {
        rangeLines.push("近点：调节力刚够看清远处，几乎没有余量看近，看近会很吃力。");
      }
      notes.push("裸眼看远、看近都要持续动用调节力，容易视疲劳、看久头痛；配远视矫正镜能解放调节、更省力。");
      notes.push("随年龄调节力下降，原本能代偿的远视会逐渐显现（看远也开始模糊），远视者通常比近视者更早需要戴镜。");
    } else {
      rangeLines.push(
        `当前按年龄估算调节力约 ${formatDiopter(amp)}，不足以克服 ${formatDiopter(h)} 的远视：**裸眼看远也难以看清**，看近更吃力。`
      );
      rangeLines.push("建议及时到专业机构验光矫正。");
      notes.push("调节力不足以代偿远视时，远近都可能模糊，应尽快验光配镜，不要硬撑。");
    }
  } else {
    // 正视：远处清晰到无穷远。
    stateLabel = `正视 / 接近平光（SE ${formatSignedDiopter(se)}）`;
    rangeLines.push("看远：**清晰到无穷远**（正视眼裸眼远处清楚）。");
    if (amp !== undefined && amp > 0) {
      const nearPointCm = 100 / amp;
      rangeLines.push(`近点（能看清的最近处）：**${formatRangeDistance(nearPointCm)}**（动用全部约 ${formatDiopter(amp)} 调节力）。`);
      rangeLines.push(`清晰范围：约 **${formatRangeDistance(nearPointCm)} 以外全部清晰**。`);
    } else if (amp !== undefined) {
      rangeLines.push("近点：调节力已近耗竭，裸眼看近困难（老视 / 老花表现）。");
    } else {
      rangeLines.push("近点（最近清晰处）取决于调节力：填入 age 可估算最近清晰距离。");
    }
    notes.push("正视眼裸眼看远清楚；看近靠调节力，随年龄下降（约 40 岁后）近点外移，即老视（老花）。");
  }

  if (hasCyl) {
    notes.push(
      "含散光：这里按等效球镜 SE = SPH + CYL/2 做粗略估算；散光会让各方向清晰度不一致，实际清晰范围会打折扣。"
    );
  }

  const inputLines = [`- 球镜：${formatSignedDiopter(sph)}${hasCyl ? ` / 柱镜 ${formatSignedDiopter(cyl)}` : ""}`];
  if (hasCyl) {
    inputLines.push(`- 等效球镜（SE = SPH + CYL/2）：**${formatSignedDiopter(se)}**`);
  }
  inputLines.push(`- 屈光状态：**${stateLabel}**`);
  if (amp !== undefined) {
    inputLines.push(
      `- 年龄：${age} 岁 → 估算调节幅度约 ${formatDiopter(amp)}（Hofstetter 平均，与 accommodation_amplitude 一致）`
    );
  }

  return textResult(`## 裸眼清晰视界估算（远点 / 近点）

> 不戴镜时，眼睛只有在「远点 ～ 近点」这段距离内能看清。近视的远点 = 100 ÷ 近视度数（cm），远点以外看远模糊，却能看清很近处；远视要靠调节力把焦点拉回。以下按等效球镜做理想化估算，仅供科普，实际以验光为准。

**输入（裸眼）**
${inputLines.join("\n")}

**裸眼清晰范围**
${renderBulletList(rangeLines, "无")}

**说明**
${renderBulletList(notes, "无")}

**提醒**
- 这是基于等效球镜的理想化估算，散光、瞳孔大小、个体调节差异都会影响实际清晰度与范围。
- 「能看清」不等于「久看不累」：长时间用眼只宜动用约一半调节力，可配合 accommodation_amplitude 评估舒适用眼距离。
- 本工具只做科普参考，不替代验光师 / 医生。`);
}

function optionalEnumNumber(
  args: ToolArgs,
  key: string,
  allowed: readonly number[]
): number | undefined {
  if (!(key in args) || args[key] === undefined) {
    return undefined;
  }
  const value = expectNumber(args, key);
  if (!allowed.includes(value)) {
    throw new Error(`参数 ${key} 必须是以下值之一：${allowed.join(", ")}`);
  }
  return value;
}

function ensureObject(value: unknown): ToolArgs {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("工具参数必须是对象");
  }
  return value as ToolArgs;
}

function expectNumber(
  args: ToolArgs,
  key: string,
  options: { min?: number; max?: number; integer?: boolean } = {}
): number {
  const value = args[key];
  if (typeof value !== "number" || Number.isNaN(value) || !Number.isFinite(value)) {
    throw new Error(`参数 ${key} 必须是数字`);
  }
  if (options.integer && !Number.isInteger(value)) {
    throw new Error(`参数 ${key} 必须是整数`);
  }
  if (options.min !== undefined && value < options.min) {
    throw new Error(`参数 ${key} 不能小于 ${options.min}`);
  }
  if (options.max !== undefined && value > options.max) {
    throw new Error(`参数 ${key} 不能大于 ${options.max}`);
  }
  return value;
}

function optionalNumber(
  args: ToolArgs,
  key: string,
  options: { min?: number; max?: number; integer?: boolean } = {}
): number | undefined {
  if (!(key in args) || args[key] === undefined) {
    return undefined;
  }
  return expectNumber(args, key, options);
}

function expectBoolean(args: ToolArgs, key: string): boolean {
  const value = args[key];
  if (typeof value !== "boolean") {
    throw new Error(`参数 ${key} 必须是布尔值`);
  }
  return value;
}

function optionalBoolean(args: ToolArgs, key: string): boolean | undefined {
  if (!(key in args) || args[key] === undefined) {
    return undefined;
  }
  return expectBoolean(args, key);
}

function expectEnum<T extends string>(args: ToolArgs, key: string, allowed: readonly T[]): T {
  const value = args[key];
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new Error(`参数 ${key} 必须是以下值之一：${allowed.join(", ")}`);
  }
  return value as T;
}

function optionalEnum<T extends string>(
  args: ToolArgs,
  key: string,
  allowed: readonly T[]
): T | undefined {
  if (!(key in args) || args[key] === undefined) {
    return undefined;
  }
  return expectEnum(args, key, allowed);
}

function optionalString(args: ToolArgs, key: string): string | undefined {
  const value = args[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new Error(`参数 ${key} 必须是字符串`);
  }
  return value.trim() || undefined;
}

function validateAxis(label: string, cyl: number, axis: number | undefined): void {
  if (cyl !== 0 && axis === undefined) {
    throw new Error(`${label}有散光时必须提供轴位`);
  }
  if (cyl === 0 && axis !== undefined) {
    throw new Error(`${label}未填写散光时不应单独提供轴位`);
  }
}

function renderPrescriptionLine(sph: number, cyl: number, axis?: number): string {
  const parts = [`SPH ${formatSignedDiopter(sph)}`];
  if (cyl !== 0) {
    parts.push(`CYL ${formatSignedDiopter(cyl)}`);
  }
  if (axis !== undefined) {
    parts.push(`AXIS ${axis}°`);
  }
  return parts.join(" / ");
}

function describeEye(sph: number, cyl: number): string {
  const parts: string[] = [];
  if (sph < 0) {
    parts.push(`${severityLabel(Math.abs(sph))}近视`);
  } else if (sph > 0) {
    parts.push(`${severityLabel(Math.abs(sph))}远视`);
  } else {
    parts.push("球镜接近平光");
  }
  if (cyl !== 0) {
    parts.push(`伴${severityLabel(Math.abs(cyl))}散光`);
  }
  return parts.join("，");
}

function severityLabel(value: number): string {
  if (value < 3) {
    return "低度";
  }
  if (value < 6) {
    return "中度";
  }
  return "高度";
}

function formatDiopter(value: number): string {
  return `${trimTrailingZeros(value.toFixed(2))}D`;
}

function formatSignedDiopter(value: number): string {
  const normalized = trimTrailingZeros(Math.abs(value).toFixed(2));
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  return `${sign}${normalized}D`;
}

function trimTrailingZeros(value: string): string {
  return value.replace(/\.?0+$/, "");
}

function renderLensType(lensType: string): string {
  const labels: Record<string, string> = {
    single_vision: "单光镜片",
    progressive: "渐进多焦点镜片",
    office: "办公镜片",
    bifocal: "双光镜片",
  };
  return labels[lensType] ?? lensType;
}

function renderBulletList(items: string[], fallback: string): string {
  if (items.length === 0) {
    return `- ${fallback}`;
  }
  return items.map((item) => `- ${item}`).join("\n");
}

function textResult(text: string): ToolResult {
  return {
    content: [{ type: "text", text }],
  };
}

function errorResult(message: string): ToolResult {
  return {
    content: [{ type: "text", text: `错误：${message}` }],
    isError: true,
  };
}

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

if (isMainModule(import.meta.url)) {
  await main();
}

function isMainModule(moduleUrl: string): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  return fileURLToPath(moduleUrl) === entry;
}
