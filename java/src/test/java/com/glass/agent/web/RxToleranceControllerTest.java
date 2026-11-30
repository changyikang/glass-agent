package com.glass.agent.web;

import com.glass.agent.tool.GlassAdvisorTools;
import com.glass.agent.tool.ToolCallHistory;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class RxToleranceControllerTest {

    private static final String ENDPOINT = "/api/tools/rx_tolerance_check";

    private final ToolCallHistory history = new ToolCallHistory();
    private final MockMvc mvc = MockMvcBuilders
            .standaloneSetup(new ToolController(new GlassAdvisorTools(), history))
            .setControllerAdvice(new ApiExceptionHandler())
            .build();

    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            {}                                      | ordered_sph
            {"measuredSph":0}                       | ordered_sph
            {"orderedSph":0}                        | measured_sph
            {"orderedSph":null,"measuredSph":0}     | ordered_sph
            {"orderedSph":0,"measuredSph":null}     | measured_sph
            """)
    void rejectsMissingOrNullSphere(String request, String field) throws Exception {
        mvc.perform(post(ENDPOINT).contentType(MediaType.APPLICATION_JSON).content(request))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.isError").value(true))
                .andExpect(jsonPath("$.error").value("错误：参数 " + field + " 必须是数字"));

        assertTrue(history.list(1).getFirst().isError());
    }

    @Test
    void acceptsExplicitPlanoSpheres() throws Exception {
        mvc.perform(post(ENDPOINT).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"orderedSph":0,"measuredSph":0}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.text").value(containsString("**合格**")));
    }
}
